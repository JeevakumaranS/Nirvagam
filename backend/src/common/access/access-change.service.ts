import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';

@Injectable()
export class AccessChangeService {
  private readonly changes = new Subject<string>();

  notifyUser(userId: string) {
    this.changes.next(userId);
  }

  streamForUser(userId: string): Observable<{ data: { type: string } }> {
    return this.changes.pipe(
      filter((changedUserId) => changedUserId === userId),
      map(() => ({ data: { type: 'access_changed' } })),
    );
  }
}
