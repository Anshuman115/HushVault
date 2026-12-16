import React, { Children, Fragment, PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStyles } from './useTheme';
import { Colors, space, typography } from '../theme';

/** A labelled group of rows with a hairline between them. */
export function ListSection({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  const styles = useStyles(makeStyles);
  return (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {Children.toArray(children).map((child, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={styles.separator} /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    title: {
      ...typography.labelLarge,
      color: c.accent,
      paddingHorizontal: space.lg,
      paddingTop: space.xl,
      paddingBottom: space.sm,
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      marginLeft: space.lg,
      backgroundColor: c.separator,
    },
  });
