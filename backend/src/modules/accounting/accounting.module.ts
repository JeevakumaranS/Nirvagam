import { Module } from '@nestjs/common';
import { AccountingService } from './accounting.service';
import { AccountingController } from './accounting.controller';
import { BooksService } from './books.service';
import { BooksController } from './books.controller';

@Module({
  controllers: [AccountingController, BooksController],
  providers: [AccountingService, BooksService],
  exports: [AccountingService, BooksService],
})
export class AccountingModule {}
