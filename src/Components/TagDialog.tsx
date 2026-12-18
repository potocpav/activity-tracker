import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import DropdownMenu from "./DropdownMenu";
import ColorPicker from "./ColorPicker";
import SmallDialog from "./SmallDialog";
import InputWrapper, { InputWrapperRef } from "./InputWrapper";
import { ButtonRow, CheckButton, ColorButton, DeleteButton } from "./Element";
import TextField from "./TextField";

// Tag rename / recolor dialog. The color picker lives inside this Dialog's Modal so
// it is layered above the dialog rather than beside it.

interface TagDialogProps {
  visible: boolean;
  onDismiss: () => void;
  nameInput: string;
  onChangeName: (name: string) => void;
  nameError: string | null;
  nameInputRef: React.RefObject<InputWrapperRef>;
  color: number;
  onChangeColor: (colorIx: number) => void;
  onDelete: () => void;
  onUpdate: () => void;
  // The group picker: a label per group, the chosen one's index, or -1 for a new group
  groupLabels: string[];
  group: number;
  onChangeGroup: (group: number) => void;
  palette: string[];
  theme: any;
}

const TagDialog: React.FC<TagDialogProps> = ({
  visible,
  onDismiss,
  nameInput,
  onChangeName,
  nameError,
  nameInputRef,
  color,
  onChangeColor,
  onDelete,
  onUpdate,
  groupLabels,
  group,
  onChangeGroup,
  palette,
  theme,
}) => {
  const [colorPickerVisible, setColorPickerVisible] = useState(false);
  const [groupMenuVisible, setGroupMenuVisible] = useState(false);

  return (
    <SmallDialog visible={visible} onDismiss={onDismiss} theme={theme}>
      <InputWrapper error={nameError} ref={nameInputRef}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14 }}>
          <TextField
            label="Tag Name"
            defaultValue={nameInput}
            onChangeText={onChangeName}
            containerStyle={{ flex: 1 }}
          />
          <ColorButton color={color} onPress={() => setColorPickerVisible(true)} />
        </View>
      </InputWrapper>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12 }}>
        <Text style={{ color: theme.onSurfaceVariant }}>Group:</Text>
        <DropdownMenu
          options={[...groupLabels.map((label, i) => ({ key: String(i), label })), { key: "-1", label: "New group" }]}
          selectedKey={String(group)}
          onSelect={(key) => {
            onChangeGroup(Number(key));
            setGroupMenuVisible(false);
          }}
          visible={groupMenuVisible}
          setVisible={setGroupMenuVisible}
          theme={theme}
        />
      </View>
      <ColorPicker
        visible={colorPickerVisible}
        palette={palette}
        selectedColor={color}
        onSelect={(colorIx) => {
          onChangeColor(colorIx);
          setColorPickerVisible(false);
        }}
        onDismiss={() => setColorPickerVisible(false)}
        theme={theme}
      />
      <SmallDialog.Actions>
        <ButtonRow>
          <DeleteButton onPress={onDelete} color={theme.onSurface} />
          <CheckButton onPress={onUpdate} color={theme.onSurface} />
        </ButtonRow>
      </SmallDialog.Actions>
    </SmallDialog>
  );
};

const styles = StyleSheet.create({
  content: {
    flex: 1,
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 10,
  },
});

export default TagDialog;
