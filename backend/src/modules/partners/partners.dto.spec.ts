import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';

describe('partner create DTOs', () => {
  it('accepts a customer without address or GSTIN when the phone has 10 digits', () => {
    const dto = Object.assign(new CreateCustomerDto(), {
      name: 'Customer',
      phone: '9876543210',
    });

    expect(validateSync(dto)).toHaveLength(0);
  });

  it('rejects invalid customer phone and GSTIN lengths', () => {
    const dto = Object.assign(new CreateCustomerDto(), {
      name: 'Customer',
      phone: '12345',
      gstin: '33AABCK1234F1Z',
    });

    expect(validateSync(dto).map(({ property }) => property)).toEqual(
      expect.arrayContaining(['phone', 'gstin']),
    );
  });

  it('limits customer name to 30 and billing address to 50 characters', () => {
    const dto = Object.assign(new CreateCustomerDto(), {
      name: 'C'.repeat(31),
      phone: '9876543210',
      billingStreet: 'A'.repeat(51),
    });

    expect(validateSync(dto).map(({ property }) => property)).toEqual(
      expect.arrayContaining(['name', 'billingStreet']),
    );
  });

  it('limits each customer billing address to 50 characters', () => {
    const dto = Object.assign(new CreateCustomerDto(), {
      name: 'Customer',
      phone: '9876543210',
      billingAddresses: [
        { address: 'A'.repeat(51), state: 'Tamil Nadu', stateCode: '33' },
      ],
    });

    expect(validateSync(dto).length).toBeGreaterThan(0);
  });

  it('accepts optional city and six-digit pincode on customer billing addresses', () => {
    const dto = plainToInstance(CreateCustomerDto, {
      name: 'Customer',
      phone: '9876543210',
      billingAddresses: [
        {
          address: 'Cross Cut Road',
          state: 'Tamil Nadu',
          stateCode: '33',
          city: 'Coimbatore',
          pincode: '641012',
        },
      ],
    });

    expect(validateSync(dto)).toHaveLength(0);
  });

  it('accepts a supplier without address, GSTIN, or location when state is provided', () => {
    const dto = Object.assign(new CreateSupplierDto(), {
      name: 'Supplier',
      companyName: 'Supplier Company',
      phone: '9876543210',
      state: 'Tamil Nadu',
      stateCode: '33',
    });

    expect(validateSync(dto)).toHaveLength(0);
  });

  it('requires supplier state and state code', () => {
    const dto = Object.assign(new CreateSupplierDto(), {
      name: 'Supplier',
      companyName: 'Supplier Company',
      phone: '9876543210',
    });

    expect(validateSync(dto).map(({ property }) => property)).toEqual(
      expect.arrayContaining(['state', 'stateCode']),
    );
  });

  it('rejects invalid supplier phone and GSTIN lengths', () => {
    const dto = Object.assign(new CreateSupplierDto(), {
      name: 'Supplier',
      companyName: 'Supplier Company',
      phone: '12345',
      gstin: '33AABCS5432G1Z',
    });

    expect(validateSync(dto).map(({ property }) => property)).toEqual(
      expect.arrayContaining(['phone', 'gstin']),
    );
  });

  it('limits supplier name to 50 characters and city to 30', () => {
    const dto = Object.assign(new CreateSupplierDto(), {
      name: 'S'.repeat(51),
      companyName: 'Supplier Company',
      phone: '9876543210',
      city: 'C'.repeat(31),
    });

    expect(validateSync(dto).map(({ property }) => property)).toEqual(
      expect.arrayContaining(['name', 'city']),
    );
  });

  it('requires a supplier company name', () => {
    const dto = Object.assign(new CreateSupplierDto(), {
      name: 'Supplier',
      phone: '9876543210',
    });

    expect(validateSync(dto).map(({ property }) => property)).toContain('companyName');
  });
});
