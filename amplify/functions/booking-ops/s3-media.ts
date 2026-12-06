/** S3 adapter for media. Uploads use presigned POST policies that enforce content type and size. */
import { GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { MediaPort } from './ops';

const s3 = new S3Client({});

function bucket(): string {
  const name = process.env.MEDIA_BUCKET;
  if (!name) throw new Error('Missing environment variable MEDIA_BUCKET');
  return name;
}

export const s3Media: MediaPort = {
  async head(key) {
    try {
      const out = await s3.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
      return { contentLength: Number(out.ContentLength ?? 0), contentType: out.ContentType };
    } catch (err) {
      if ((err as { name?: string }).name === 'NotFound') return undefined;
      throw err;
    }
  },

  async presignPost({ key, contentType, maxBytes, expiresSec }) {
    const out = await createPresignedPost(s3, {
      Bucket: bucket(),
      Key: key,
      Expires: expiresSec,
      Conditions: [
        ['content-length-range', 1, maxBytes],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
    });
    return { url: out.url, fields: out.fields };
  },

  async presignGet(key, expiresSec) {
    return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: expiresSec });
  },

  async remove(key) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  },
};
