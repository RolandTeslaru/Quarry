import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { LibraryService } from './library.service';
import { LineageRepository } from './lineage.repository';
import { LineageService } from './lineage.service';
import { ResourceRepository } from './resource.repository';
import { FolderService } from './services/folder/folder.service';
import { ProjectService } from './services/project/project.service';
import { TrashService } from './services/trash/trash.service';

@Module({
    imports:   [DiscoveryModule],
    providers: [LibraryService, ProjectService, FolderService, ResourceRepository, TrashService, LineageService, LineageRepository],
    // ResourceRepository: for services creating or trashing their resources' library rows in their own transaction (@EnsureResource).
    // ProjectService, FolderService, TrashService: for the Library's own controller (platform/server); applications use
    // LibraryService.
    exports:   [LibraryService, ResourceRepository, ProjectService, FolderService, TrashService],
})
export class LibraryModule {}
