import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { FormError } from './FormError';
import { PasswordField } from './PasswordField';
import { TextField } from './TextField';
import { useStyles } from './useTheme';
import { errorText } from '../domain/errorText';
import {
  LIMIT_ERROR,
  limitBytesFromGb,
  R2_DEFAULT_LIMIT_GB,
} from '../domain/r2Limit';
import type { R2Values } from '../platform/cloudVault';
import { Colors, space, typography } from '../theme';

const steps = [
  'In the Cloudflare dashboard open R2 and create a bucket.',
  'Create an R2 API token with Object Read & Write, limited to that bucket.',
  'Copy the Account ID, Access Key ID and Secret Access Key here.',
];

const fields = [
  { key: 'accountId', label: 'Account ID' },
  { key: 'accessKeyId', label: 'Access Key ID' },
  { key: 'secretAccessKey', label: 'Secret Access Key' },
  { key: 'bucket', label: 'Bucket name' },
] as const;

/** The Cloudflare R2 values with the setup steps. Without [withLimit] the size limit is the default. */
export function R2Form({
  withLimit,
  submitLabel,
  onSubmit,
}: {
  withLimit?: boolean;
  submitLabel: string;
  onSubmit: (values: R2Values) => Promise<void>;
}) {
  const styles = useStyles(makeStyles);
  const [typed, setTyped] = useState({
    accountId: '',
    accessKeyId: '',
    secretAccessKey: '',
    bucket: '',
  });
  const [limitGb, setLimitGb] = useState(R2_DEFAULT_LIMIT_GB);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    const values = {
      accountId: typed.accountId.trim(),
      accessKeyId: typed.accessKeyId.trim(),
      secretAccessKey: typed.secretAccessKey.trim(),
      bucket: typed.bucket.trim(),
    };
    const missing = fields.find(field => !values[field.key]);
    if (missing) {
      setError(`Enter the ${missing.label}.`);
      return;
    }
    const limitBytes = limitBytesFromGb(limitGb);
    if (limitBytes === null) {
      setError(LIMIT_ERROR);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ ...values, limitBytes });
    } catch (caught) {
      setError(errorText(caught, 'Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <View style={styles.steps}>
        {steps.map((step, index) => (
          <Text key={step} style={styles.step}>
            {`${index + 1}. ${step}`}
          </Text>
        ))}
        <Text style={styles.facts}>
          Free: 10 GB stored, 1 million writes and 10 million reads a month.
          Cloudflare needs a card on the account to turn R2 on.
        </Text>
      </View>
      {fields.map(field => {
        const Field =
          field.key === 'secretAccessKey' ? PasswordField : TextField;
        return (
          <Field
            key={field.key}
            label={field.label}
            value={typed[field.key]}
            onChangeText={value =>
              setTyped(current => ({ ...current, [field.key]: value }))
            }
          />
        );
      })}
      {withLimit ? (
        <TextField
          label="Size limit (GB)"
          value={limitGb}
          onChangeText={setLimitGb}
          keyboardType="decimal-pad"
        />
      ) : null}
      {error ? <FormError text={error} /> : null}
      <Button label={submitLabel} loading={busy} onPress={submit} />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    form: { gap: space.lg },
    steps: { gap: space.xs },
    step: { ...typography.bodySmall, color: c.text },
    facts: {
      ...typography.bodySmall,
      color: c.textMuted,
      marginTop: space.sm,
    },
  });
