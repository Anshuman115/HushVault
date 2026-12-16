import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LegacyButton as Button } from '../components/LegacyButton';
import { Field } from '../components/Field';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { PrivacyFact } from '../components/PrivacyFact';
import { SurfaceCard } from '../components/SurfaceCard';
import { colors, type } from '../theme';

type Props = {
  hasVault: boolean;
  onOpenExisting: () => void;
  onCreate: (password: string) => Promise<void>;
  onUnlock: (password: string) => Promise<void>;
  onBiometric: () => Promise<void>;
  biometricAvailable: boolean;
};

export function WelcomeScreen({
  hasVault,
  onOpenExisting,
  onCreate,
  onUnlock,
  onBiometric,
  biometricAvailable,
}: Props) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'welcome' | 'create' | 'unlock'>(
    hasVault ? 'unlock' : 'welcome',
  );
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (password.length < 10) {
      setError('Use at least 10 characters.');
      return;
    }
    if (mode === 'create' && password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (mode === 'create') await onCreate(password);
      else await onUnlock(password);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function biometric() {
    setError('');
    try {
      await onBiometric();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Please try again.',
      );
    }
  }

  if (mode === 'welcome') {
    return (
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={styles.welcomeInner}>
          <BrandMark size="large" />
          <Text style={styles.brand}>
            Hush<Text style={styles.brandAccent}>Vault</Text>
          </Text>
          <Text style={styles.tagline}>
            PRIVATE TODAY.{'\n'}YOURS TOMORROW.
          </Text>
          <View style={styles.facts}>
            <PrivacyFact
              icon={<Icon name="lock" size={18} color={colors.brand} />}
              label="Locked on your device"
            />
            <PrivacyFact
              icon={<Icon name="eyeOff" size={18} color={colors.brand} />}
              label="Hidden from gallery"
            />
            <PrivacyFact
              icon={<Icon name="cloudOff" size={18} color={colors.brand} />}
              label="No cloud required"
            />
            <PrivacyFact
              icon={<Icon name="fingerprint" size={18} color={colors.brand} />}
              label="Unlock with biometrics"
            />
          </View>
          <Text style={styles.quote}>
            Some memories{'\n'}are meant to stay yours.
          </Text>
          <View style={styles.cta}>
            <Button label="Create vault" onPress={() => setMode('create')} />
            <Button
              label="Open existing vault"
              variant="secondary"
              onPress={onOpenExisting}
            />
          </View>
          <Text style={styles.footer}>Your privacy. Your control.</Text>
        </View>
      </ScrollView>
    );
  }

  const creating = mode === 'create';
  const dark = !creating;
  return (
    <ScrollView
      style={[styles.root, dark && styles.darkRoot]}
      contentContainerStyle={[
        styles.scroll,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.formWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => setMode('welcome')}
          style={styles.back}
        >
          <Icon
            name="back"
            size={18}
            color={dark ? colors.ivory : colors.textDark}
          />
        </Pressable>
        <View style={styles.formBrand}>
          <BrandMark size="compact" tone={dark ? 'dark' : 'light'} />
          <Text style={[styles.formBrandText, dark && styles.darkText]}>
            Hush<Text style={styles.brandAccent}>Vault</Text>
          </Text>
        </View>
        <Text style={[styles.formTitle, dark && styles.darkText]}>
          {creating ? 'Create Your Vault' : 'Unlock Your Vault'}
        </Text>
        <Text style={[styles.formSubtitle, dark && styles.darkMuted]}>
          {creating
            ? 'A strong password keeps your memories safe.'
            : 'Your private media is waiting for you.'}
        </Text>
        <SurfaceCard tone={dark ? 'dark' : 'light'}>
          <Field
            label="Password"
            value={password}
            onChangeText={value => {
              setPassword(value);
              setError('');
            }}
            placeholder="Enter your password"
            secureTextEntry
            tone={dark ? 'dark' : 'paper'}
          />
          {creating ? (
            <Field
              label="Confirm password"
              value={confirmation}
              onChangeText={value => {
                setConfirmation(value);
                setError('');
              }}
              placeholder="Repeat your password"
              secureTextEntry
              tone={dark ? 'dark' : 'paper'}
            />
          ) : null}
          {creating ? (
            <View style={styles.checklist}>
              <Check
                text="At least 10 characters"
                active={password.length >= 10}
              />
              <Check
                text="Contains letters and numbers"
                active={/[a-zA-Z]/.test(password) && /\d/.test(password)}
              />
              <Check
                text="Passwords match"
                active={password.length > 0 && password === confirmation}
              />
              <Check text="Strong password" active={password.length >= 12} />
            </View>
          ) : null}
          {error ? (
            <Text
              accessibilityRole="alert"
              style={[styles.error, dark && styles.darkError]}
            >
              {error}
            </Text>
          ) : null}
          <Button
            label={creating ? 'Create Vault' : 'Unlock'}
            variant={dark ? 'secondary' : 'primary'}
            loading={busy}
            onPress={submit}
          />
        </SurfaceCard>
        {!creating && biometricAvailable ? (
          <Pressable
            accessibilityRole="button"
            onPress={biometric}
            style={styles.biometric}
          >
            <Icon name="fingerprint" size={20} color={colors.sage} />
            <Text style={[styles.biometricText, styles.darkMuted]}>
              Use biometrics
            </Text>
          </Pressable>
        ) : null}
        <Text style={[styles.noReset, dark && styles.darkMuted]}>
          {creating
            ? 'There is no password reset. Keep your password somewhere safe.'
            : 'Password fallback is always available.'}
        </Text>
      </View>
    </ScrollView>
  );
}

function Check({ text, active }: { text: string; active: boolean }) {
  return (
    <View style={styles.check}>
      <Icon
        name="check"
        size={14}
        color={active ? colors.success : colors.faint}
      />
      <Text style={[styles.checkText, active && styles.checkActive]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ivory },
  scroll: { flexGrow: 1 },
  cta: { alignSelf: 'stretch', marginTop: 28, gap: 12 },
  darkRoot: { backgroundColor: colors.forest },
  welcomeInner: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 42,
    paddingBottom: 28,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  brand: {
    ...type.headline,
    color: colors.textDark,
    fontSize: 27,
    marginTop: 14,
  },
  brandAccent: { color: colors.brand, fontFamily: type.bodyBold.fontFamily },
  tagline: {
    ...type.label,
    color: colors.muted,
    textAlign: 'center',
    letterSpacing: 4,
    lineHeight: 20,
    marginTop: 6,
  },
  facts: { alignSelf: 'stretch', marginTop: 34 },
  quote: {
    ...type.body,
    color: colors.brandDark,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 20,
    marginBottom: 'auto',
  },
  footer: { ...type.data, color: colors.muted, marginTop: 14 },
  formWrap: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 32,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  back: {
    width: 48,
    height: 48,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  formBrand: { alignItems: 'center', marginBottom: 20 },
  formBrandText: {
    ...type.title,
    fontFamily: type.bodyBold.fontFamily,
    color: colors.textDark,
    marginTop: 8,
  },
  formTitle: {
    ...type.display,
    color: colors.textDark,
    textAlign: 'center',
    fontSize: 28,
  },
  formSubtitle: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  checklist: { marginBottom: 16, gap: 7 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkText: { ...type.data, color: colors.muted },
  checkActive: { color: colors.brandDark },
  error: { ...type.data, color: colors.danger, marginBottom: 12 },
  biometric: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
  },
  biometricText: { ...type.bodyBold, color: colors.brand },
  noReset: {
    ...type.data,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 20,
    lineHeight: 19,
  },
  darkText: { color: colors.ivory },
  darkMuted: { color: colors.sage },
  darkError: { color: '#f0b1a8' },
});
