import React, { useState } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppBar } from '../src/components/AppBar';
import { Button } from '../src/components/Button';
import { CheckMark } from '../src/components/CheckMark';
import { Dialog } from '../src/components/Dialog';
import { ErrorState } from '../src/components/ErrorState';
import { PasswordField } from '../src/components/PasswordField';
import { ProgressBar } from '../src/components/ProgressBar';
import { SegmentedControl } from '../src/components/SegmentedControl';
import { Sheet } from '../src/components/Sheet';
import { StatusMark } from '../src/components/StatusMark';
import { TextField } from '../src/components/TextField';
import { ToastProvider, useToast } from '../src/components/Toast';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

test('a loading button cannot be pressed again', () => {
  const onPress = jest.fn();
  const { rerender } = render(<Button label="Save" onPress={onPress} />);
  fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  rerender(<Button label="Save" onPress={onPress} loading />);
  fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('a destructive dialog confirms or cancels, and the scrim cancels', () => {
  const onConfirm = jest.fn();
  const onClose = jest.fn();
  render(
    <Dialog
      visible
      title="Delete from both?"
      message="This cannot be undone."
      confirmLabel="Delete"
      cancelLabel="Cancel"
      destructive
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  expect(screen.getByText('This cannot be undone.')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.press(screen.getByLabelText('Close'));
  expect(onClose).toHaveBeenCalledTimes(2);
});

test('a sheet shows its content while visible and closes from the scrim', () => {
  const onClose = jest.fn();
  const { rerender } = render(
    <Sheet visible onClose={onClose}>
      <Text>Sheet body</Text>
    </Sheet>,
  );
  expect(screen.getByText('Sheet body')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Close'));
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(
    <Sheet visible={false} onClose={onClose}>
      <Text>Sheet body</Text>
    </Sheet>,
  );
  expect(screen.queryByText('Sheet body')).toBeNull();
});

test('a toast shows one message at a time and hides after about 2.5 seconds', () => {
  jest.useFakeTimers();
  function Trigger() {
    const toast = useToast();
    return <Text onPress={() => toast('3 removed from phone')}>go</Text>;
  }
  render(
    <SafeAreaProvider>
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    </SafeAreaProvider>,
  );
  fireEvent.press(screen.getByText('go'));
  expect(screen.getByText('3 removed from phone')).toBeTruthy();
  act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByText('3 removed from phone')).toBeTruthy();
  act(() => jest.advanceTimersByTime(600));
  expect(screen.queryByText('3 removed from phone')).toBeNull();
  jest.useRealTimers();
});

test('a toast with an action stays about 5 seconds and pressing the action hides it and runs it', () => {
  jest.useFakeTimers();
  const onPress = jest.fn();
  function Trigger() {
    const toast = useToast();
    return (
      <Text
        onPress={() => toast('Moved', { action: { label: 'Undo', onPress } })}
      >
        go
      </Text>
    );
  }
  render(
    <SafeAreaProvider>
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    </SafeAreaProvider>,
  );
  fireEvent.press(screen.getByText('go'));
  act(() => jest.advanceTimersByTime(4900));
  expect(screen.getByText('Moved')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Undo'));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Moved')).toBeNull();

  fireEvent.press(screen.getByText('go'));
  act(() => jest.advanceTimersByTime(5100));
  expect(screen.queryByText('Moved')).toBeNull();
  jest.useRealTimers();
});

test('a newer toast replaces the one on screen', () => {
  function Trigger() {
    const toast = useToast();
    return (
      <>
        <Text onPress={() => toast('first')}>one</Text>
        <Text onPress={() => toast('second')}>two</Text>
      </>
    );
  }
  render(
    <SafeAreaProvider>
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    </SafeAreaProvider>,
  );
  fireEvent.press(screen.getByText('one'));
  fireEvent.press(screen.getByText('two'));
  expect(screen.queryByText('first')).toBeNull();
  expect(screen.getByText('second')).toBeTruthy();
});

test('a password field hides its text until Show password is pressed', () => {
  render(
    <PasswordField label="Password" value="secret" onChangeText={jest.fn()} />,
  );
  expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
  fireEvent.press(screen.getByLabelText('Show password'));
  expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
  expect(screen.getByLabelText('Hide password')).toBeTruthy();
});

test('a text field shows its error under the input', () => {
  render(
    <TextField
      label="Email"
      value=""
      onChangeText={jest.fn()}
      error="Enter an email"
    />,
  );
  expect(screen.getByText('Enter an email')).toBeTruthy();
});

test('a segmented control reports the tapped option', () => {
  function Host() {
    const [value, setValue] = useState<'all' | 'photos'>('all');
    return (
      <SegmentedControl
        options={[
          { value: 'all', label: 'All' },
          { value: 'photos', label: 'Photos' },
        ]}
        value={value}
        onChange={setValue}
      />
    );
  }
  render(<Host />);
  expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  fireEvent.press(screen.getByRole('radio', { name: 'Photos' }));
  expect(screen.getByRole('radio', { name: 'Photos' })).toBeChecked();
});

test('a progress bar reports its percentage, or none while indeterminate', () => {
  const { rerender } = render(<ProgressBar value={0.4} />);
  expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: 40 });
  rerender(<ProgressBar />);
  expect(
    screen.getByRole('progressbar').props.accessibilityValue,
  ).toBeUndefined();
});

test('status and selection marks announce what they mean', () => {
  render(
    <>
      <StatusMark status="cloudOnly" />
      <StatusMark status="waiting" />
      <CheckMark checked />
    </>,
  );
  expect(screen.getByLabelText('Cloud only')).toBeTruthy();
  expect(screen.getByLabelText('Waiting')).toBeTruthy();
});

test('an error state offers a retry and an app bar offers Back', () => {
  const onRetry = jest.fn();
  const onBack = jest.fn();
  render(
    <SafeAreaProvider>
      <AppBar title="Details" onBack={onBack} />
      <ErrorState message="Could not load" onRetry={onRetry} />
    </SafeAreaProvider>,
  );
  expect(screen.getByText('Could not load')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledTimes(1);
});
