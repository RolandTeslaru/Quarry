/// <reference types="node" />
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

// `$$NAME$$`: upper-case letters, digits and underscores between two `$$`. Anything else with `$$` is left alone.
const PLACEHOLDER = /\$\$([A-Z][A-Z0-9_]*)\$\$/g;

const DEFINITION_FILE = 'template.yml';

// Never a template's files: what running or testing its code leaves in the folder.
const IGNORED = new Set(['__pycache__', '.venv', '.pytest_cache', '.DS_Store']);


// A workspace repository's template: a folder of real files, so its code can be edited and tested as what it is.
// Its template.yml says what it is, and which files are rendered once per instance: Car's v4, Owner's v2. Every
// other file is the workspace's: rendered once when it's created, and again when the template's version moves on.
//
//   id: holocron-pipelines
//   version: 3
//   instance:
//     - object_types/$$OBJECT_TYPE$$/v$$VERSION$$.py
//   params:
//     workspace: []
//     instance:  [OBJECT_TYPE, VERSION, BACKING_DATASET, EDITS_DATASET, MERGED_DATASET, PRIMARY_KEY]
//
// Rendering replaces each `$$NAME$$` in a file's path and contents with its value, lexically. The values must be
// exactly the params the template declares for that kind of file: one missing or unknown is an error, and so is a
// placeholder with no value.
export namespace RepositoryTemplate {

    export const Definition = z.object({
        id:          z.string().min(1),
        version:     z.number().int().positive(),
        displayName: z.string().min(1),
        description: z.string().default(''),
        instance:    z.string().min(1).array().default([]),       // template paths of the files rendered per instance
        params:      z.object({
            workspace: z.string().array().default([]),
            instance:  z.string().array().default([]),
        }).default({ workspace: [], instance: [] }),
    });
    export type Definition = z.infer<typeof Definition>;

    // A template path → its contents, as written in the folder: placeholders and all.
    export type Files = Record<string, string>;

    export interface Loaded {
        readonly definition: Definition;
        readonly workspace:  Files;
        readonly instance:   Files;
    }

    export type Values = Record<string, string>;



    // The folder's definition and files, split into the workspace's and the instance's.
    export async function load(directory: string): Promise<Loaded> {

        const definition = Definition.parse(parseYaml(await fs.readFile(path.join(directory, DEFINITION_FILE), 'utf8')));
        const instancePaths = new Set(definition.instance);

        const workspace: Files = {};
        const instance: Files = {};

        for (const file of await listFiles(directory)) {
            if (file === DEFINITION_FILE)
                continue;

            const contents = await fs.readFile(path.join(directory, file), 'utf8');

            if (instancePaths.has(file))
                instance[file] = contents;
            else
                workspace[file] = contents;
        }

        const missing = definition.instance.filter(file => !(file in instance));

        if (missing.length > 0)
            throw new Error(`${definition.id}: template.yml lists instance files the folder doesn't have: ${missing.join(', ')}`);

        return { definition, workspace, instance };
    }



    // The workspace's files: what a new workspace starts with, and what a version update replaces.
    export function renderWorkspace(template: Loaded, values: Values): Files {
        return render(template.definition, 'workspace', template.workspace, values);
    }



    // One instance's files: Car's v4.
    export function renderInstance(template: Loaded, values: Values): Files {
        return render(template.definition, 'instance', template.instance, values);
    }



    function render(definition: Definition, kind: 'workspace' | 'instance', files: Files, values: Values): Files {

        assertParams(definition, kind, values);

        const rendered: Files = {};

        for (const [file, contents] of Object.entries(files)) {
            const target = replace(file, values, file);

            rendered[target] = replace(contents, values, file);
        }

        return rendered;
    }



    // The values must be exactly the params declared for this kind of file.
    function assertParams(definition: Definition, kind: 'workspace' | 'instance', values: Values): void {

        const declared = definition.params[kind];
        const given    = Object.keys(values);

        const missing = declared.filter(name => !given.includes(name));
        const unknown = given.filter(name => !declared.includes(name));

        if (missing.length > 0 || unknown.length > 0)
            throw new Error(`${definition.id} ${kind} params: missing ${missing.join(', ') || 'none'}, unknown ${unknown.join(', ') || 'none'}`);
    }



    function replace(text: string, values: Values, file: string): string {
        return text.replace(PLACEHOLDER, (_placeholder, name: string) => {
            if (!(name in values))
                throw new Error(`${file}: no value for $$${name}$$`);

            return values[name];
        });
    }
}



// Every file under the folder, as a path relative to it with forward slashes.
async function listFiles(directory: string): Promise<string[]> {

    const entries = await fs.readdir(directory, { recursive: true, withFileTypes: true });
    const files: string[] = [];

    for (const entry of entries) {
        const file = path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep);

        if (entry.isFile() && !file.some(segment => IGNORED.has(segment)))
            files.push(file.join('/'));
    }

    return files.sort();
}
