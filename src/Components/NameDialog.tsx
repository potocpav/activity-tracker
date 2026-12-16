import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import SmallDialog from "./SmallDialog";
import TextField from "./TextField";
import { ButtonRow, CheckButton, CloseButton } from "./Element";
import { useAppTheme } from "../Model/Theme";

/** A dialog asking for a name, such as a tab's. Saving an empty name is not offered. */
const NameDialog = ({
  visible,
  title,
  initialName,
  onDismiss,
  onSave,
}: {
  visible: boolean;
  title: string;
  initialName: string;
  onDismiss: () => void;
  onSave: (name: string) => void;
}) => {
  const theme = useAppTheme();
  const [name, setName] = useState(initialName);
  useEffect(() => {
    if (visible) {
      setName(initialName);
    }
  }, [visible, initialName]);
  const trimmed = name.trim();

  return (
    <SmallDialog visible={visible} onDismiss={onDismiss} theme={theme}>
      <Text style={{ color: theme.onSurface, fontSize: 20, marginBottom: 16 }}>{title}</Text>
      <TextField label="Name" defaultValue={initialName} onChangeText={setName} autoFocus selectTextOnFocus />
      <SmallDialog.Actions>
        <ButtonRow>
          <CloseButton onPress={onDismiss} color={theme.onSurface} />
          <CheckButton
            onPress={() => {
              if (trimmed !== "") {
                onSave(trimmed);
              }
            }}
            color={trimmed === "" ? theme.outline : theme.onSurface}
          />
        </ButtonRow>
      </SmallDialog.Actions>
    </SmallDialog>
  );
};

export default NameDialog;
