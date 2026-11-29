import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';

export interface OfficeEvent {
  type: string;
  runId: string;
  seedId?: string;
  room: string;
  status: string;
  details: string;
  timestamp: string;
}

@Injectable()
export class OfficeTelemetryService {
  private readonly events = new Subject<{ classId: string; event: MessageEvent }>();

  stream(classId: string): Observable<MessageEvent> {
    return this.events.pipe(
      filter(entry => entry.classId === classId),
      map(entry => entry.event),
    );
  }

  publish(classId: string, event: OfficeEvent): void {
    this.events.next({
      classId,
      event: { type: event.type, data: event },
    });
  }
}
