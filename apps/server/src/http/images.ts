import type { FastifyInstance } from 'fastify';
import { PRODUCT_ID_PATTERN } from '@beer/shared';
import type { ProductImages } from '../catalog/productImages.ts';
import { sendError } from './errors.ts';

/** `GET /api/images/vinbudin/:productId`: product photo without its white background. */
export function registerImageRoutes(app: FastifyInstance, images: ProductImages): void {
  app.get<{ Params: { productId: string } }>(
    '/api/images/vinbudin/:productId',
    async (request, reply) => {
      const { productId } = request.params;
      // Only plain product numbers: the URL we fetch upstream is built from it.
      if (!PRODUCT_ID_PATTERN.test(productId)) {
        return sendError(reply, 'NOT_FOUND', 'Unknown product');
      }
      const image = await images.get(productId.replace(/^0+(?=\d)/, ''));
      if (!image) return sendError(reply, 'NOT_FOUND', 'No image for this product');
      return reply
        .header('content-type', image.contentType)
        .header(
          'cache-control',
          image.cleaned ? 'public, max-age=2592000, immutable' : 'public, max-age=3600',
        )
        .send(image.body);
    },
  );
}
