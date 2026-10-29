import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { Observable } from 'rxjs';
import { ColorTone, OrganizerCatalog, OrganizerColor, OrganizerTag } from './models';

const BASE = '/api/organizer';

@Service()
export class OrganizerApi {
  private readonly http = inject(HttpClient);

  catalog(): Observable<OrganizerCatalog> {
    return this.http.get<OrganizerCatalog>(BASE);
  }

  createColor(name: string, tone: ColorTone): Observable<OrganizerColor> {
    return this.http.post<OrganizerColor>(`${BASE}/colors`, { name, tone });
  }

  updateColor(id: string, name: string, tone: ColorTone): Observable<OrganizerColor> {
    return this.http.put<OrganizerColor>(`${BASE}/colors/${id}`, { name, tone });
  }

  reorderColors(ids: string[]): Observable<OrganizerCatalog> {
    return this.http.put<OrganizerCatalog>(`${BASE}/colors/order`, { ids });
  }

  deleteColor(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/colors/${id}`);
  }

  createTag(name: string): Observable<OrganizerTag> {
    return this.http.post<OrganizerTag>(`${BASE}/tags`, { name });
  }

  renameTag(id: string, name: string): Observable<OrganizerTag> {
    return this.http.put<OrganizerTag>(`${BASE}/tags/${id}`, { name });
  }

  deleteTag(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/tags/${id}`);
  }
}
