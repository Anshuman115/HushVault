import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BucketForm } from '../components/BucketForm';
import { ScrollPage } from '../components/ScrollPage';
import { useToast } from '../components/Toast';
import type { RootStackParamList } from '../navigation/types';
import { connectR2, connectS3 } from '../platform/cloudVault';
import { space } from '../theme';

/** Adds a Cloudflare R2 bucket (route AddR2) or an S3-compatible bucket (route AddS3). */
export function AddBucketScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'AddR2' | 'AddS3'>) {
  const toast = useToast();
  const connected = (bucket: string) => {
    toast(`${bucket} connected`);
    navigation.goBack();
  };
  return (
    <ScrollPage
      title={
        route.name === 'AddS3'
          ? 'Add S3-compatible storage'
          : 'Add Cloudflare R2'
      }
      onBack={() => navigation.goBack()}
    >
      <View style={styles.form}>
        {route.name === 'AddS3' ? (
          <BucketForm
            provider="s3"
            withLimit
            submitLabel="Connect"
            onSubmit={async values => {
              await connectS3(values);
              connected(values.bucket);
            }}
          />
        ) : (
          <BucketForm
            provider="r2"
            withLimit
            submitLabel="Connect"
            onSubmit={async values => {
              await connectR2(values);
              connected(values.bucket);
            }}
          />
        )}
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.lg, paddingTop: space.lg },
});
