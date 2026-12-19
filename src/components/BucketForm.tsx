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
  DEFAULT_LIMIT_GB,
} from '../domain/bucketLimit';
import type { R2Values, S3Values } from '../platform/cloudVault';
import { Colors, space, typography } from '../theme';

const forms = {
  r2: {
    steps: [
      'In the Cloudflare dashboard open R2 and create a bucket.',
      'Create an R2 API token with Object Read & Write, limited to that bucket.',
      'Copy the Account ID, Access Key ID and Secret Access Key here.',
    ],
    facts:
      'Free: 10 GB stored, 1 million writes and 10 million reads a month. Cloudflare needs a card on the account to turn R2 on.',
    fields: [
      { key: 'accountId', label: 'Account ID' },
      { key: 'accessKeyId', label: 'Access Key ID' },
      { key: 'secretAccessKey', label: 'Secret Access Key' },
      { key: 'bucket', label: 'Bucket name' },
    ],
  },
  s3: {
    steps: [],
    facts: '',
    fields: [
      {
        key: 'endpoint',
        label: 'Endpoint URL',
        hint: 'The S3 endpoint from your provider, like https://s3.us-west-004.backblazeb2.com',
      },
      {
        key: 'region',
        label: 'Region',
        hint: 'From your provider. Use auto if it does not name one.',
      },
      { key: 'bucket', label: 'Bucket name' },
      { key: 'accessKeyId', label: 'Access key ID' },
      { key: 'secretAccessKey', label: 'Secret access key' },
    ],
  },
} as const;

type FormValues = { r2: R2Values; s3: S3Values };

/** The values of a Cloudflare R2 or S3-compatible bucket. R2 shows its setup steps. Without [withLimit] the size limit is the default. */
export function BucketForm<P extends keyof FormValues>({
  provider,
  withLimit,
  submitLabel,
  onSubmit,
}: {
  provider: P;
  withLimit?: boolean;
  submitLabel: string;
  onSubmit: (values: FormValues[P]) => Promise<void>;
}) {
  const styles = useStyles(makeStyles);
  const { steps, facts, fields } = forms[provider];
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [limitGb, setLimitGb] = useState(DEFAULT_LIMIT_GB);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    const values = Object.fromEntries(
      fields.map(field => [field.key, (typed[field.key] ?? '').trim()]),
    );
    const missing = fields.find(field => !values[field.key]);
    if (missing) {
      setError(`Enter the ${missing.label}.`);
      return;
    }
    if (provider === 's3' && !/^https:\/\//i.test(values.endpoint)) {
      setError('The endpoint must start with https://.');
      return;
    }
    const limitBytes = limitBytesFromGb(limitGb);
    if (limitBytes === null) {
      setError(LIMIT_ERROR);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ ...values, limitBytes } as unknown as FormValues[P]);
    } catch (caught) {
      setError(errorText(caught, 'Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      {steps.length ? (
        <View style={styles.steps}>
          {steps.map((step, index) => (
            <Text key={step} style={styles.step}>
              {`${index + 1}. ${step}`}
            </Text>
          ))}
          <Text style={styles.facts}>{facts}</Text>
        </View>
      ) : null}
      {fields.map(field => {
        const Field =
          field.key === 'secretAccessKey' ? PasswordField : TextField;
        return (
          <View key={field.key} style={styles.field}>
            <Field
              label={field.label}
              value={typed[field.key] ?? ''}
              onChangeText={value =>
                setTyped(current => ({ ...current, [field.key]: value }))
              }
            />
            {'hint' in field ? (
              <Text style={styles.hint}>{field.hint}</Text>
            ) : null}
          </View>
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
    field: { gap: space.xs },
    hint: { ...typography.bodySmall, color: c.textMuted },
    step: { ...typography.bodySmall, color: c.text },
    facts: {
      ...typography.bodySmall,
      color: c.textMuted,
      marginTop: space.sm,
    },
  });
