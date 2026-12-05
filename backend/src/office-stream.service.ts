import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, filter, map, merge, timer } from 'rxjs';

export interface IngestEventMeta {
  subjectId: string;
  title: string;
  sourceName: string;
  totalChunks: number;
  summary: string;
  suggestedQuestion: string;
  ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed';
  sourceMode: 'deterministic_no_ai' | 'gemini' | 'gemini_lite' | 'ollama_local';
  modelUsed: string;
  isAiGenerated: boolean;
  firstChunkId?: string;
}

export interface StudentStudyTelemetryMetadata {
  classId: string;
  studentId: string;
  subjectId: string;
  subjectName: string;
  topic: string;
  pedagogicalStatus: 'processing' | 'answered' | 'evidence_missing' | 'blocked' | 'failed';
  modelUsed?: string;
  latencyMs?: number;
  learningGap?: { kind: 'tentativa_cola' | 'erro_conceitual'; persisted: boolean };
}

export interface OfficeEvent {
  type: string;
  runId: string;
  seedId?: string;
  subjectId?: string;
  room: string;
  status: string;
  details: string;
  timestamp: string;
  origin?: 'student_portal';
  metadata?: StudentStudyTelemetryMetadata;
  ingestMeta?: IngestEventMeta;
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

  streamWithHeartbeat(classId: string, intervalMs = 15000): Observable<MessageEvent> {
    const heartbeats$ = timer(0, intervalMs).pipe(
      map(() => ({
        type: 'heartbeat',
        data: { type: 'heartbeat', timestamp: new Date().toISOString() },
      })),
    );
    return merge(this.stream(classId), heartbeats$);
  }

  publish(classId: string, event: OfficeEvent): void {
    this.events.next({
      classId,
      event: { type: event.type, data: event },
    });
  }
}
