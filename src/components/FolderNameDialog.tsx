import React, { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import { TextField } from './TextField';

type Props = {
  visible: boolean;
  title: string;
  confirmLabel: string;
  initialName?: string;
  /** Gets the trimmed, non-empty name. A rejection shows under the field; the caller closes the dialog on success. */
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

export function FolderNameDialog({
  visible,
  title,
  confirmLabel,
  initialName = '',
  onSubmit,
  onClose,
}: Props) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setError(undefined);
  }, [visible, initialName]);

  async function submit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name');
      return;
    }
    try {
      await onSubmit(trimmed);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Try again.');
    }
  }

  return (
    <Dialog
      visible={visible}
      title={title}
      confirmLabel={confirmLabel}
      cancelLabel="Cancel"
      onConfirm={submit}
      onClose={onClose}
    >
      <TextField
        label="Folder name"
        value={name}
        onChangeText={setName}
        error={error}
        autoFocus
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
    </Dialog>
  );
}
