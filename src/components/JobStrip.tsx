import React, { useEffect, useState } from 'react';
import { JobName, JobProgress, jobText } from '../domain/jobProgress';
import { cancelJob, onJobProgress } from '../platform/jobProgress';
import { ProgressStrip } from './ProgressStrip';

/** The progress and Cancel of a running import, export, cloud removal or delete. */
export function JobStrip({ job }: { job: JobName }) {
  const [progress, setProgress] = useState<JobProgress | null>(null);
  useEffect(() => onJobProgress(setProgress), []);
  return (
    <ProgressStrip
      label={jobText(job, progress)}
      value={
        progress && progress.total > 0
          ? progress.done / progress.total
          : undefined
      }
      cancelLabel="Cancel"
      onCancel={() => cancelJob(job)}
    />
  );
}
