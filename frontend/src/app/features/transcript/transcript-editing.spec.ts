import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { detail } from '../../testing/fixtures';
import { TranscriptState } from './transcript-state';

const URL = '/api/transcripts/abc/document';

describe('TranscriptState editing', () => {
  let state: TranscriptState;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), TranscriptState, ConfirmationService, MessageService],
    });
    state = TestBed.inject(TranscriptState);
    http = TestBed.inject(HttpTestingController);
    state.load(detail());
  });

  afterEach(() => vi.useRealTimers());

  it('debounces edits into a single PUT after 800ms', () => {
    state.setBlockText('b00001', 'Bir');
    state.setBlockText('b00001', 'Bir iki');
    state.renameSpeaker('S1', 'Ünal Bey');
    expect(state.saveState()).toBe('pending');

    vi.advanceTimersByTime(799);
    http.expectNone(URL);
    vi.advanceTimersByTime(1);

    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      speakers: { S1: 'Ünal Bey', S2: 'Konuşmacı 2' },
      blocks: [{ id: 'b00001', speakerKey: 'S1', text: 'Bir iki' }],
    });
  });

  it('marks saved after the PUT succeeds', async () => {
    state.setBlockSpeaker('b00002', 'S1');
    vi.advanceTimersByTime(800);
    expect(state.saveState()).toBe('saving');
    http.expectOne(URL).flush(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.saveState()).toBe('saved');
    expect(state.blocks()[1].speakerKey).toBe('S1');
  });

  it('rename is reflected for every block of that speaker immediately', () => {
    state.renameSpeaker('S2', 'Eli');
    expect(state.nameOf('S2')).toBe('Eli');
    expect(state.orderedNames()).toEqual(['Konuşmacı 1', 'Eli']);
  });

  it('empty speaker name is rejected and previous name kept', () => {
    expect(state.renameSpeaker('S1', '   ')).toBe(false);
    expect(state.nameOf('S1')).toBe('Konuşmacı 1');
    expect(state.saveState()).toBe('idle');
  });

  it('409 sets conflict state and disables editing', async () => {
    state.setBlockText('b00001', 'x');
    vi.advanceTimersByTime(800);
    http.expectOne(URL).flush({ detail: 'işleniyor' }, { status: 409, statusText: 'Conflict' });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.saveState()).toBe('conflict');
    expect(state.editable()).toBe(false);
    http.expectOne('/api/transcripts/abc'); // re-reads the regenerating transcript
  });

  it('editing comes back once the regenerated transcript is ready', async () => {
    state.setBlockText('b00001', 'x');
    vi.advanceTimersByTime(800);
    http.expectOne(URL).flush(null, { status: 409, statusText: 'Conflict' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne('/api/transcripts/abc').flush(detail());
    await vi.advanceTimersByTimeAsync(0);
    expect(state.editable()).toBe(true);
    expect(state.saveState()).toBe('idle');
  });

  it('failed save is retried after 5 seconds with the same changes', async () => {
    state.setBlockText('b00001', 'x');
    vi.advanceTimersByTime(800);
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.saveState()).toBe('error');

    await vi.advanceTimersByTimeAsync(5000);
    expect(http.expectOne(URL).request.body.blocks).toEqual([{ id: 'b00001', speakerKey: 'S1', text: 'x' }]);
  });
});
