import { DeviceEventEmitter } from 'react-native';
import type { JobName, JobProgress } from '../domain/jobProgress';
import { cancelJob as cancelCloudJob } from './cloudVault';
import { cancelJob as cancelLibraryJob } from './localLibrary';

/** Calls `listener` with the progress of every long job, a few times a second; returns the way to stop. */
export function onJobProgress(listener: (progress: JobProgress) => void) {
  const subscription = DeviceEventEmitter.addListener(
    'HushVaultJobProgress',
    listener,
  );
  return () => subscription.remove();
}

/** Stops `job` before its next item or chunk; what it finished stays done and its result counts the rest as cancelled. */
export function cancelJob(job: JobName) {
  return job === 'import' || job === 'export'
    ? cancelLibraryJob()
    : cancelCloudJob();
}
