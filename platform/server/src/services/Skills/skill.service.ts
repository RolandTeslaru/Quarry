import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import type { MCP } from '@quarry/shared/domain';

const ROOT = join(__dirname, '../../../skills');



@Injectable()
export class SkillService implements OnModuleInit {

    private readonly skills: Record<string, MCP.Skill.Meta> = {};



    public async onModuleInit(): Promise<void> {
        const catalog = await loadSkills(ROOT, { strict: true });

        for (const { uri, frontmatter } of catalog.entries) {
            this.skills[uri] = {
                name:        frontmatter.name,
                description: frontmatter.description,
                uri,
            };
        }
    }



    public list(): MCP.Skill.Meta[] {
        return Object.values(this.skills);
    }



    public async read(name: string): Promise<string> {
        const skill = this.skills[`skill://${name}/SKILL.md`];

        if (!skill)
            throw new NotFoundException('Unknown skill. Use quarry_skills_list to find a workflow.');

        // Resolve paths only from the published catalog.
        return readFile(join(ROOT, skill.name, 'SKILL.md'), 'utf8');
    }
}
