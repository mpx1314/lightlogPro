export interface CompressedImageResult {
  dataUrl: string;
  originalSizeKb: number;
  compressedSizeKb: number;
  width: number;
  height: number;
}

/**
 * Compresses a user-selected or camera-captured image on-device via Canvas
 * into a compact JPEG thumbnail suitable for local SQLite storage.
 */
export function compressImageFile(
  file: File,
  maxDimension = 760,
  quality = 0.68
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const originalSizeKb = Number((file.size / 1024).toFixed(1));
    const reader = new FileReader();

    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式暂不支持，请选择 JPG/PNG/WebP'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('浏览器不支持画布压缩'));
          return;
        }

        // Fill white background for transparent PNGs converted to JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64Length = dataUrl.split(',')[1]?.length ?? 0;
        const byteSize = Math.floor((base64Length * 3) / 4);
        const compressedSizeKb = Number(Math.max(0.5, byteSize / 1024).toFixed(1));

        resolve({
          dataUrl,
          originalSizeKb,
          compressedSizeKb,
          width,
          height,
        });
      };

      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        reject(new Error('图片解码失败'));
      }
    };

    reader.readAsDataURL(file);
  });
}
