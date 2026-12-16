import React from 'react';
import { EmptyState } from './EmptyState';

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <EmptyState
      icon="alert"
      title="Something went wrong"
      message={message}
      action={{ label: 'Try again', onPress: onRetry }}
    />
  );
}
