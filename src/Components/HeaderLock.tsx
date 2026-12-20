import { useEffect } from "react";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Button } from "./Element";
import { Theme } from "../Model/Theme";
import { authenticate, deauthenticate, useAuthenticated } from "../Model/useAuthenticated";

/**
 * A lock in the screen's header, for screens that list locked activities: it unlocks to show
 * them, and once open, locks again. Shown only when `show`, i.e. there are locked activities
 * and "Hide locked activities" is on.
 */
export const useHeaderLock = (navigation: any, show: boolean, theme: Theme) => {
  const authenticated = useAuthenticated();
  useEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        show ? (
          <Button onPress={() => (authenticated ? deauthenticate() : authenticate())}>
            <MaterialCommunityIcons
              name={authenticated ? "lock-open-variant" : "lock"}
              size={24}
              color={theme.onSurface}
            />
          </Button>
        ) : null,
    });
  }, [navigation, show, authenticated, theme]);
};
