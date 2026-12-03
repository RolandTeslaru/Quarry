import { StdioMiddleware } from './stdio-middleware';

/** As many as a failure needs: a traceback, the error at its end. */
const TAIL_LINES = 50;


/** The last lines the process printed on stderr: why it failed, when it does. */
export class StderrTailMiddleware extends StdioMiddleware {

    private readonly lines: string[] = [];

    public override stderr(line: string): void {

        this.lines.push(line);

        if (this.lines.length > TAIL_LINES)
            this.lines.shift();
    }

    public get tail(): string {
        return this.lines.join('\n');
    }
}
