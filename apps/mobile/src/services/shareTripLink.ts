import { Share } from "react-native";

export async function shareTripLink(url: string): Promise<void> {
  await Share.share(
    { message: url, url },
    { dialogTitle: "Share live trip link" },
  );
}
