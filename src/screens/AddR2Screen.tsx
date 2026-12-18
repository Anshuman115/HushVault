import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { R2Form } from '../components/R2Form';
import { ScrollPage } from '../components/ScrollPage';
import { useToast } from '../components/Toast';
import type { RootStackParamList } from '../navigation/types';
import { connectR2 } from '../platform/cloudVault';
import { space } from '../theme';

export function AddR2Screen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'AddR2'>) {
  const toast = useToast();
  return (
    <ScrollPage title="Add Cloudflare R2" onBack={() => navigation.goBack()}>
      <View style={styles.form}>
        <R2Form
          withLimit
          submitLabel="Connect"
          onSubmit={async values => {
            await connectR2(values);
            toast(`${values.bucket} connected`);
            navigation.goBack();
          }}
        />
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.lg, paddingTop: space.lg },
});
