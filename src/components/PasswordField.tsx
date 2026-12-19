import React, { useState } from 'react';
import { IconButton } from './IconButton';
import { TextField, TextFieldProps } from './TextField';

export function PasswordField(props: Omit<TextFieldProps, 'trailing'>) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...props}
      secureTextEntry={!shown}
      trailing={
        <IconButton
          icon={shown ? 'eyeOff' : 'eye'}
          label={shown ? 'Hide password' : 'Show password'}
          onPress={() => setShown(current => !current)}
        />
      }
    />
  );
}
