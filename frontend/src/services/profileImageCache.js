import { Capacitor } from "@capacitor/core";

import {
  Filesystem,
  Directory,
} from "@capacitor/filesystem";

const ROOT = "taskflow-profile-images";

const MAX_IMAGE_SIZE =
  5 * 1024 * 1024;

const safeSegment = (value) =>
  encodeURIComponent(String(value));

const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result);

      resolve(
        result.substring(
          result.indexOf(",") + 1
        )
      );
    };

    reader.onerror = reject;

    reader.readAsDataURL(blob);
  });


export const cacheProfileImage = async ({
  ownerId,
  userId,
  imageUrl,
}) => {
  if (
    !ownerId ||
    !userId ||
    !imageUrl ||
    Capacitor.getPlatform() !== "android"
  ) {
    return "";
  }

  try {
    const url = new URL(imageUrl);

    if (url.protocol !== "https:") {
      return "";
    }

    const response = await fetch(
      imageUrl,
      {
        signal: AbortSignal.timeout(15000),
        credentials: "omit",
      }
    );

    if (!response.ok) {
      throw new Error(
        "Profile image download failed"
      );
    }

    const blob = await response.blob();

    const extensions = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };

    const extension =
      extensions[blob.type];

    if (
      !extension ||
      blob.size > MAX_IMAGE_SIZE
    ) {
      throw new Error(
        "Unsupported profile image"
      );
    }

    const path =
      `${ROOT}/` +
      `${safeSegment(ownerId)}/` +
      `${safeSegment(userId)}.` +
      extension;

    const data =
      await blobToBase64(blob);

    await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Data,
      recursive: true,
    });

    return path;

  } catch (error) {
    console.warn(
      "[ProfileCache] Image unavailable"
    );

    return "";
  }
};


export const getCachedProfileImageUrl =
  async (path) => {
    if (!path) return "";

    try {
      const result =
        await Filesystem.getUri({
          path,
          directory: Directory.Data,
        });

      return Capacitor.convertFileSrc(
        result.uri
      );

    } catch {
      return "";
    }
  };
