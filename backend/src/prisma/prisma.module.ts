import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { CommonPrismaService } from './common-prisma.service';

@Global()
@Module({
  providers: [PrismaService, CommonPrismaService],
  exports: [PrismaService, CommonPrismaService],
})
export class PrismaModule {}
