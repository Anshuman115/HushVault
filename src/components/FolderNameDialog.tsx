import React, { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import { TextField } from './TextField';
import { errorText } from '../domain/errorText';

type Props = {
  visible: boolean;
  title: string;
  confirmLabel: string;
  /** The field's label; defaults to the folder name label. */
  label?: string;
  initialName?: string;
  /** Gets the trimmed, non-empty name. A rejection shows under the field; the caller closes the dialog on success. */
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

export function FolderNameDialog({
  visible,
  title,
  confirmLabel,
  label = 'Folder name',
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
      setError(errorText(failure, 'Try again.'));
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
        label={label}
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
