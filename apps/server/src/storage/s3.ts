import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Storage } from './index.ts';
import { contentDisposition } from './serve.ts';

type Options = { bucket: string; endpoint: string | undefined; forcePathStyle: boolean };

const linkLifetime = 300;

export function s3Storage({ bucket, endpoint, forcePathStyle }: Options): Storage {
  const client = new S3Client({ ...(endpoint && { endpoint }), forcePathStyle });

  return {
    async put(file, content) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: file.id,
          Body: new Uint8Array(await content.arrayBuffer()),
          ContentLength: file.size,
          ContentType: file.contentType,
        }),
      );
    },

    async serve(file) {
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: file.id,
          ResponseContentType: file.contentType,
          ResponseContentDisposition: contentDisposition(file),
        }),
        { expiresIn: linkLifetime },
      );
      return new Response(null, {
        status: 302,
        headers: { Location: url, 'Cache-Control': `private, max-age=${linkLifetime - 60}` },
      });
    },

    async delete(id) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: id }));
    },
  };
}
