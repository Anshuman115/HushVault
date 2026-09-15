import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Icon } from './Icon';
import { colors } from '../theme';

/** Provider marks for consumer accounts and vendor-neutral storage protocols. */
export function ProviderMark({ name }: { name: string }) {
  const label =
    name === 'Local dummy storage' || name === 'On device only'
      ? 'On device only provider mark'
      : `${name} provider mark`;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label}
      style={styles.frame}
    >
      {name === 'Google Drive' ? (
        <Svg width={30} height={28} viewBox="0 0 30 28">
          <Path fill="#0F9D58" d="M10 1h10L10 19H0z" />
          <Path fill="#F4B400" d="M20 1l10 18H20L10 1z" />
          <Path fill="#4285F4" d="M0 19h30l-5 8H5z" />
        </Svg>
      ) : name === 'Dropbox' ? (
        <Svg width={30} height={28} viewBox="0 0 30 28">
          <Path
            fill="#0061FF"
            d="M7.5 1L15 6 7.5 11 0 6zM22.5 1L30 6l-7.5 5L15 6zM7.5 12l7.5 5-7.5 5L0 17zM22.5 12l7.5 5-7.5 5-7.5-5zM15 19l7.5 5L15 28l-7.5-4z"
          />
        </Svg>
      ) : name === 'OneDrive' ? (
        <Icon name="cloud" size={28} color="#0078D4" />
      ) : name === 'Box' ? (
        <View style={[styles.vendor, styles.vendorBlue]}>
          <Text style={styles.vendorText}>BOX</Text>
        </View>
      ) : name === 'WebDAV' ? (
        <Text style={styles.dav}>DAV</Text>
      ) : name === 'Amazon S3' ? (
        <View style={[styles.s3, styles.s3Amazon]}>
          <Text style={styles.s3Text}>S3</Text>
        </View>
      ) : name === 'Cloudflare R2' ? (
        <View style={[styles.s3, styles.s3Cloudflare]}>
          <Text style={styles.s3Text}>R2</Text>
        </View>
      ) : name === 'Backblaze B2' ? (
        <View style={[styles.s3, styles.s3Backblaze]}>
          <Text style={styles.s3Text}>B2</Text>
        </View>
      ) : name === 'Wasabi' ? (
        <View style={[styles.s3, styles.s3Wasabi]}>
          <Text style={styles.s3Text}>W</Text>
        </View>
      ) : name === 'MinIO or custom S3' ? (
        <View style={[styles.s3, styles.s3Minio]}>
          <Text style={styles.s3Text}>M</Text>
        </View>
      ) : name === 'Encrypted folder export' ? (
        <Icon name="folder" size={24} color={colors.brand} />
      ) : (
        <Icon name="lock" size={24} color={colors.brand} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dav: {
    fontSize: 16,
    fontWeight: '800',
    fontStyle: 'italic',
    color: '#253449',
  },
  s3: {
    width: 30,
    height: 32,
    backgroundColor: '#8C4B12',
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  s3Text: { fontSize: 14, fontWeight: '700', color: '#ffffff' },
  vendor: {
    width: 32,
    height: 32,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vendorBlue: { backgroundColor: '#0061D5' },
  vendorText: { fontSize: 10, fontWeight: '800', color: '#ffffff' },
  s3Amazon: { backgroundColor: '#D97706' },
  s3Cloudflare: { backgroundColor: '#F38020' },
  s3Backblaze: { backgroundColor: '#E94E1B' },
  s3Wasabi: { backgroundColor: '#6C9E3D' },
  s3Minio: { backgroundColor: '#C72C48' },
});
