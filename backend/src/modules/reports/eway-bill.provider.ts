import { BadRequestException } from '@nestjs/common';

export type EWayBillGenerationMode = 'MOCK' | 'OFFICIAL';
export type EWayBillStatus =
  | 'NOT_GENERATED'
  | 'SAMPLE_GENERATED'
  | 'GENERATED'
  | 'CANCELLED';

export interface EWayBillTransportDetails {
  supplyType: 'OUTWARD' | 'INWARD';
  subSupplyType: number;
  subSupplyTypeLabel: string;
  fromPincode: string;
  toPincode: string;
  distanceKm: number;
  transportMode: 'ROAD' | 'RAIL' | 'AIR' | 'SHIP';
  transporterId?: string;
  transporterName?: string;
  transDocNo?: string;
  transDocDate?: string;
  vehicleNumber?: string;
  vehicleType: 'R' | 'O';
}

export interface EWayBillPartySnapshot {
  name: string;
  gstin: string | null;
  address: string;
  city?: string | null;
  state: string;
  stateCode: string;
  pincode: string;
}

export interface EWayBillItemSnapshot {
  slNo: number;
  productName: string;
  description?: string | null;
  hsnCode: string;
  quantity: number;
  unit: string;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface EWayBillDocumentSnapshot {
  watermark: string;
  isSample: boolean;
  generationMode: EWayBillGenerationMode;
  sampleReferenceNumber: string;
  generatedAt: string;
  illustrativeValidUpto: string;
  documentType: string;
  sourceDocumentType: string;
  documentNumber: string;
  documentDate: string;
  consignor: EWayBillPartySnapshot;
  consignee: EWayBillPartySnapshot;
  dispatchFrom: EWayBillPartySnapshot | null;
  shipTo: EWayBillPartySnapshot | null;
  items: EWayBillItemSnapshot[];
  totals: {
    totalTaxableValue: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    totalTax: number;
    roundOff: number;
    additionalCharges: number;
    totalInvoiceValue: number;
  };
}

export interface EWayBillGenerateRequest {
  organizationId: string;
  sourceDocumentType: string;
  sourceDocumentId: string;
  snapshotBase: Omit<
    EWayBillDocumentSnapshot,
    | 'watermark'
    | 'isSample'
    | 'generationMode'
    | 'sampleReferenceNumber'
    | 'generatedAt'
    | 'illustrativeValidUpto'
  >;
  transportDetails: EWayBillTransportDetails;
  sequenceNumber: number;
}

export interface EWayBillProviderResult {
  sampleReferenceNumber: string;
  generationMode: EWayBillGenerationMode;
  status: 'SAMPLE_GENERATED' | 'GENERATED';
  generatedAt: Date;
  documentSnapshot: EWayBillDocumentSnapshot;
}

export interface EWayBillProvider {
  readonly mode: EWayBillGenerationMode;
  generate(input: EWayBillGenerateRequest): Promise<EWayBillProviderResult>;
}

export const SAMPLE_EWB_WATERMARK =
  'SAMPLE – NOT VALID FOR MOVEMENT OF GOODS';

export class MockEWayBillProvider implements EWayBillProvider {
  readonly mode: EWayBillGenerationMode = 'MOCK';

  async generate(
    input: EWayBillGenerateRequest,
  ): Promise<EWayBillProviderResult> {
    const now = new Date();
    const year = now.getFullYear();
    const seq = String(Math.max(1, input.sequenceNumber)).padStart(4, '0');
    const uniqueSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const sampleReferenceNumber = `SAMPLE-EWB-${year}-${seq}-${uniqueSuffix}`;

    // Illustrative validity per Rule 138(10) CGST Rules (displayed as illustrative only)
    const kmPerDay = input.transportDetails.vehicleType === 'O' ? 20 : 200;
    const validityDays = Math.max(
      1,
      Math.ceil(input.transportDetails.distanceKm / kmPerDay),
    );
    const illustrativeValidUpto = new Date(
      now.getTime() + validityDays * 86400000,
    ).toISOString();

    const documentSnapshot: EWayBillDocumentSnapshot = {
      ...input.snapshotBase,
      watermark: SAMPLE_EWB_WATERMARK,
      isSample: true,
      generationMode: 'MOCK',
      sampleReferenceNumber,
      generatedAt: now.toISOString(),
      illustrativeValidUpto,
    };

    return {
      sampleReferenceNumber,
      generationMode: 'MOCK',
      status: 'SAMPLE_GENERATED',
      generatedAt: now,
      documentSnapshot,
    };
  }
}

export class OfficialEWayBillProvider implements EWayBillProvider {
  readonly mode: EWayBillGenerationMode = 'OFFICIAL';

  async generate(): Promise<EWayBillProviderResult> {
    throw new BadRequestException(
      'Official NIC GST E-Way Bill API integration is not configured yet. Use Sample Mode (Mock) for testing.',
    );
  }
}
