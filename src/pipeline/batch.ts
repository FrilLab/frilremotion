export type BatchItemStatus = 'succeeded' | 'failed' | 'skipped' | 'cancelled';

export type BatchItemResult<TReport> = {
  projectPath: string;
  projectId?: string;
  outputPath?: string;
  status: BatchItemStatus;
  report?: TReport;
  error?: string;
  durationSeconds: number;
};

export type BatchSummary<TReport> = {
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  cancelled: number;
  concurrency: number;
  durationSeconds: number;
  items: BatchItemResult<TReport>[];
};

export type RunBatchOptions<TReport> = {
  projectPaths: readonly string[];
  concurrency?: number;
  signal?: AbortSignal;
  onItemComplete?: (item: BatchItemResult<TReport>) => void;
  worker: (projectPath: string, signal?: AbortSignal) => Promise<{
    projectId?: string;
    outputPath?: string;
    skipped?: boolean;
    report?: TReport;
  }>;
};

/**
 * Execute multiple project renders sequentially by default (or with bounded concurrency).
 * Individual failures are captured per item and never hide remaining batch results.
 */
export const runBatch = async <TReport>(options: RunBatchOptions<TReport>): Promise<BatchSummary<TReport>> => {
  const concurrency = Math.max(1, Math.min(4, Math.floor(options.concurrency ?? 1)));
  const startedAt = process.hrtime.bigint();
  const items: Array<BatchItemResult<TReport> | undefined> = new Array(options.projectPaths.length);
  let nextIndex = 0;

  const runWorker = async (): Promise<void> => {
    while (true) {
      const currentIndex = nextIndex++;
      if (currentIndex >= options.projectPaths.length) return;
      const projectPath = options.projectPaths[currentIndex];
      const itemStart = process.hrtime.bigint();

      if (options.signal?.aborted) {
        const result: BatchItemResult<TReport> = {
          projectPath,
          status: 'cancelled',
          error: 'Batch cancelled before project started',
          durationSeconds: 0,
        };
        items[currentIndex] = result;
        options.onItemComplete?.(result);
        continue;
      }

      try {
        const outcome = await options.worker(projectPath, options.signal);
        const durationSeconds = Number(process.hrtime.bigint() - itemStart) / 1e9;
        const result: BatchItemResult<TReport> = {
          projectPath,
          ...(outcome.projectId ? {projectId: outcome.projectId} : {}),
          ...(outcome.outputPath ? {outputPath: outcome.outputPath} : {}),
          status: outcome.skipped ? 'skipped' : 'succeeded',
          ...(outcome.report ? {report: outcome.report} : {}),
          durationSeconds,
        };
        items[currentIndex] = result;
        options.onItemComplete?.(result);
      } catch (error) {
        const durationSeconds = Number(process.hrtime.bigint() - itemStart) / 1e9;
        const status: BatchItemStatus = options.signal?.aborted ? 'cancelled' : 'failed';
        const result: BatchItemResult<TReport> = {
          projectPath,
          status,
          error: error instanceof Error ? error.message : String(error),
          durationSeconds,
        };
        items[currentIndex] = result;
        options.onItemComplete?.(result);
      }
    }
  };

  await Promise.all(Array.from({length: Math.min(concurrency, options.projectPaths.length)}, () => runWorker()));
  const finalized = items.filter((item): item is BatchItemResult<TReport> => item !== undefined);

  return {
    total: finalized.length,
    succeeded: finalized.filter((i) => i.status === 'succeeded').length,
    failed: finalized.filter((i) => i.status === 'failed').length,
    skipped: finalized.filter((i) => i.status === 'skipped').length,
    cancelled: finalized.filter((i) => i.status === 'cancelled').length,
    concurrency,
    durationSeconds: Number(process.hrtime.bigint() - startedAt) / 1e9,
    items: finalized,
  };
};
