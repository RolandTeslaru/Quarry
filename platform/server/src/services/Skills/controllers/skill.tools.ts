import { Injectable } from '@nestjs/common';
import { Resource, ResourceTemplate, Tool } from '@nestjs/mcp';
import { MCP } from '@quarry/shared/domain';
import { SkillService } from '../skill.service';

import Skill = MCP.Skill;



@Injectable()
export class SkillTools {

    public constructor(private readonly skills: SkillService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_skills_list'),
        description:  'Find Quarry workflow guides by name and purpose. Load only the relevant one with quarry_skills_read.',
        outputSchema: Skill.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public list(): Skill.List.Response {
        return { skills: this.skills.list() };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_skills_read'),
        description:  'Read one workflow guide by its exact name from quarry_skills_list. This performs no operations.',
        inputSchema:  Skill.Read.Request,
        outputSchema: Skill.Read.Response,
        annotations:  { readOnlyHint: true },
    })
    public async read(request: Skill.Read.Request): Promise<Skill.Read.Response> {

        const { name } = request;

        return {
            name,
            markdown: await this.skills.read(name),
        };
    }



    @Resource({
        name:        'quarry-skills',
        uri:         'quarry://skills/index',
        mimeType:    'application/json',
        description: 'Quarry workflow names, descriptions and Markdown resource URIs.',
    })
    public index(): Skill.List.Response {
        return this.list();
    }



    @ResourceTemplate({
        name:        'quarry-skill',
        uriTemplate: 'skill://{name}/SKILL.md',
        mimeType:    'text/markdown',
        description: 'Read one workflow at the URI listed in quarry://skills/index.',
    })
    public markdown({ name }: Skill.Read.Request): Promise<string> {
        return this.skills.read(name);
    }
}
