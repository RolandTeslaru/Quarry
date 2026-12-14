import ts from 'typescript'

const SUBSCRIPTIONS = new Set(['useStore', 'useWith'])
const ACCESS        = ts.ModifierFlags.AccessibilityModifier
const APP_INTERNAL  = /^@quarry\/[\w-]+-microservice\//



export function review(file, text, report) {

    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    const lineOf = position => source.getLineAndCharacterOfPosition(position).line + 1
    const flag   = (node, message) => report(lineOf(node.getStart(source)), message)

    function visit(node) {
        if (ts.isClassDeclaration(node)) {
            reviewClass(node, flag)
            reviewSpacing(node.members, source, lineOf, report)
        }

        if (ts.isCallExpression(node))
            reviewSubscription(node, flag)

        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            if (APP_INTERNAL.test(node.moduleSpecifier.text))
                flag(node.moduleSpecifier, 'Import an application through its package entry point.')
        }

        ts.forEachChild(node, visit)
    }

    visit(source)
    reviewSpacing(source.statements, source, lineOf, report)
}



function reviewClass(declaration, flag) {

    const name     = declaration.name?.text
    const abstract = ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Abstract

    if (name?.endsWith('SDKImpl') && !abstract && !getDecorator(declaration, 'SDK'))
        flag(declaration.name, 'Register the SDK with @SDK().')

    for (const member of declaration.members) {
        if (!member.name && !ts.isConstructorDeclaration(member))
            continue

        const target = member.name ?? member

        if (!ts.isPrivateIdentifier(target) && !(ts.getCombinedModifierFlags(member) & ACCESS))
            flag(target, 'Declare public, protected or private explicitly.')

        const operation = getDecorator(member, 'Repository.Operation')

        if (!operation)
            continue

        const transaction = getDecorator(member, 'Transactional')

        if (!transaction) {
            flag(operation, 'Place @Transactional() above @Repository.Operation().')
        }
        else if (transaction.pos > operation.pos) {
            const message = 'Move @Transactional() above @Repository.Operation().'

            if (!flag(transaction, message))
                flag(operation, message)
        }
    }
}



function getDecorator(node, name) {
    return ts.getDecorators(node)?.find(decorator => {
        const expression = decorator.expression

        return ts.isCallExpression(expression) && expression.expression.getText() === name
    })
}



function reviewSubscription(call, flag) {

    const method = call.expression

    if (!ts.isPropertyAccessExpression(method) || !SUBSCRIPTIONS.has(method.name.text))
        return

    const [selector] = call.arguments

    if (!selector) {
        flag(method.name, 'Select only the store fields needed for rendering.')
        return
    }

    if (!ts.isArrowFunction(selector) && !ts.isFunctionExpression(selector))
        return

    const [parameter] = selector.parameters

    let result = selector.body

    if (ts.isBlock(result)) {
        const [statement] = result.statements

        if (result.statements.length !== 1 || !ts.isReturnStatement(statement) || !statement.expression)
            return

        result = statement.expression
    }

    while (ts.isParenthesizedExpression(result))
        result = result.expression

    if (parameter && ts.isIdentifier(result) && parameter.name.getText() === result.text)
        flag(result, 'Select individual store fields or an explicit tuple.')
}



function reviewSpacing(nodes, source, lineOf, report) {

    for (let i = 1; i < nodes.length; i++) {
        const previous = nodes[i - 1]
        const current  = nodes[i]

        if (ts.isSourceFile(current.parent)) {
            if (!ts.isFunctionDeclaration(previous) || !ts.isFunctionDeclaration(current))
                continue
        }

        if (previous.name && current.name && previous.name.getText() === current.name.getText())
            continue

        const comment = ts.getLeadingCommentRanges(source.text, current.pos)?.[0]
        const start   = comment?.pos ?? current.getStart(source)
        const gap     = lineOf(start) - lineOf(previous.end) - 1

        if (gap < 3)
            report(lineOf(start), 'Separate declarations with three blank lines.')
    }
}
