import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { z } from 'zod';

/**
 * Tiny NestJS pipe that validates body with a Zod schema, replacing the parsed value.
 *
 * Usage:
 *   @Body(new ZodPipe(CreateTenantRequestSchema)) body: z.infer<typeof CreateTenantRequestSchema>
 */
@Injectable()
export class ZodPipe<T extends z.ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown, _metadata: ArgumentMetadata): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        details: { issues: result.error.issues },
      });
    }
    return result.data;
  }
}
