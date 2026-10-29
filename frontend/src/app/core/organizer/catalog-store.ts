import { HttpErrorResponse } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { ColorTone, OrganizerCatalog, OrganizerColor, OrganizerTag } from '@core/api/models';
import { OrganizerApi } from '@core/api/organizer-api';
import { lastValueFrom, Observable } from 'rxjs';

const SAVE_FAILED = 'Kaydedilemedi.';

/** The server explains refusals in Turkish in the ProblemDetails `detail`; anything else is a generic failure. */
function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const detail = (error.error as { detail?: unknown } | null)?.detail;
    if (typeof detail === 'string' && detail) return detail;
  }
  return SAVE_FAILED;
}

/** The user's colors and tags, shared by the list, the recording page and the manage dialog. */
@Service()
export class OrganizerCatalogStore {
  private readonly api = inject(OrganizerApi);
  private readonly state = signal<OrganizerCatalog>({ colors: [], tags: [] });
  private readonly isLoaded = signal(false);
  private loading: Promise<void> | null = null;

  /** Empty until the first load finishes. */
  readonly catalog = this.state.asReadonly();
  /** True once the catalog came from the server, so an empty one means "no colors" and not "not here yet". */
  readonly loaded = this.isLoaded.asReadonly();

  colorById(id: string): OrganizerColor | undefined {
    return this.state().colors.find((c) => c.id === id);
  }

  tagById(id: string): OrganizerTag | undefined {
    return this.state().tags.find((t) => t.id === id);
  }

  /** Loads the catalog once; later calls share the same promise. A failed load can be retried. */
  load(): Promise<void> {
    this.loading ??= this.reload().catch((error: unknown) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  async reload(): Promise<void> {
    this.state.set(await lastValueFrom(this.api.catalog()));
    this.isLoaded.set(true);
  }

  createColor(name: string, tone: ColorTone): Promise<OrganizerColor> {
    return this.mutate(this.api.createColor(name, tone));
  }

  updateColor(id: string, name: string, tone: ColorTone): Promise<OrganizerColor> {
    return this.mutate(this.api.updateColor(id, name, tone));
  }

  reorderColors(ids: string[]): Promise<OrganizerCatalog> {
    return this.mutate(this.api.reorderColors(ids));
  }

  deleteColor(id: string): Promise<void> {
    return this.mutate(this.api.deleteColor(id));
  }

  /** Resolves with the new tag so a caller can attach it to recordings right away. */
  createTag(name: string): Promise<OrganizerTag> {
    return this.mutate(this.api.createTag(name));
  }

  renameTag(id: string, name: string): Promise<OrganizerTag> {
    return this.mutate(this.api.renameTag(id, name));
  }

  deleteTag(id: string): Promise<void> {
    return this.mutate(this.api.deleteTag(id));
  }

  /** Runs one change; a refusal rejects with the server's message and leaves the catalog as it was. */
  private async mutate<T>(call: Observable<T>): Promise<T> {
    let result: T;
    try {
      result = await lastValueFrom(call);
    } catch (error) {
      throw new Error(errorMessage(error));
    }
    await this.reload();
    return result;
  }
}
