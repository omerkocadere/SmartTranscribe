import { Component, inject, input } from '@angular/core';
import { ReducedMotion } from '@core/ui/reduced-motion';
import { Skeleton } from 'primeng/skeleton';

/**
 * What the recording view looks like before it has anything to show: the title and the facts under it, the audio bar, a few
 * blocks of the conversation and, beside them, the card to organize the recording. Shaped like the real thing so that nothing
 * jumps when it arrives. Hidden from assistive technology; whoever shows it says that the recording is loading.
 */
@Component({
  selector: 'app-transcript-skeleton',
  imports: [Skeleton],
  host: { class: 'block', 'aria-hidden': 'true', 'data-skeleton': '' },
  template: `
    <div class="mb-6">
      @if (showTitle()) {
        <p-skeleton width="min(100%, 20rem)" height="3rem" borderRadius="0.5rem" [animation]="animation()" />
      }
      <div class="flex flex-wrap gap-x-5 gap-y-1" [class.mt-2]="showTitle()">
        @for (width of facts; track $index) {
          <div class="flex h-5 items-center"><p-skeleton [width]="width" height="1rem" [animation]="animation()" /></div>
        }
      </div>
    </div>

    <p-skeleton class="mb-6" height="3.375rem" borderRadius="1rem" [animation]="animation()" />

    <div class="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div class="flex min-w-0 flex-col gap-1">
        @for (block of blocks; track $index) {
          <div class="flex gap-4 px-2 py-3">
            <p-skeleton class="shrink-0" width="4.5rem" height="1rem" [animation]="animation()" />
            <div class="flex min-w-0 flex-1 flex-col gap-3">
              <p-skeleton width="8rem" height="1rem" [animation]="animation()" />
              <div class="flex flex-col gap-2">
                @for (line of block; track $index) {
                  <p-skeleton [width]="line" height="1rem" [animation]="animation()" />
                }
              </div>
            </div>
          </div>
        }
      </div>

      <div class="flex flex-col gap-4 self-start rounded-2xl border border-surface-800 p-4">
        <p-skeleton width="9rem" height="1.5rem" [animation]="animation()" />
        @for (field of fields; track $index) {
          <div class="flex flex-col gap-2">
            <p-skeleton width="3.5rem" height="1rem" [animation]="animation()" />
            <p-skeleton height="2.25rem" borderRadius="0.5rem" [animation]="animation()" />
          </div>
        }
        <div class="flex flex-col gap-2">
          <p-skeleton width="2.5rem" height="1rem" [animation]="animation()" />
          <p-skeleton height="1rem" [animation]="animation()" />
          <p-skeleton width="60%" height="1rem" [animation]="animation()" />
        </div>
      </div>
    </div>
  `,
})
export class TranscriptSkeleton {
  /** The recording page shows the title above the facts; the drawer already has it in its header. */
  readonly showTitle = input(true);

  protected readonly animation = inject(ReducedMotion).skeletonAnimation;
  /** The widths of the facts line: date, length, cost, speakers, style. */
  protected readonly facts = ['8.5rem', '4.5rem', '7rem', '9rem', '6rem'];
  /** The conversation: the widths of the lines of each block. */
  protected readonly blocks = [
    ['100%', '96%', '58%'],
    ['100%', '82%'],
    ['94%', '100%', '66%'],
    ['100%', '70%'],
  ];
  /** The card's two selects. */
  protected readonly fields = [0, 1];
}
