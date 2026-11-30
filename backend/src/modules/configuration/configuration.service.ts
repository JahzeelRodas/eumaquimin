import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PHASE2_AUDIT_ACTIONS, ENTITY_TYPES } from '../../common/constants/metadata.constants';
import { NotFoundError, ValidationError } from '../../common/exceptions/app-error';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import type { RequestMeta } from '../../common/utils/request-meta.util';
import type { UpdateCompanyDto } from './dto/configuration.dto';

interface SettingDefinition {
  category: string;
  description: string;
  isSystem: boolean;
  validate: (value: unknown) => Prisma.InputJsonValue;
}

const COMPANY_FIELD_LIMITS: Record<string, number> = {
  legalName: 200,
  tradeName: 200,
  taxId: 40,
  address: 300,
  city: 120,
  country: 80,
  phone: 40,
  email: 320,
  website: 200,
  logoUrl: 500,
  footerText: 2000,
  legalText: 4000,
};

const COMPANY_PROFILE_KEY = 'company.profile';

function normalizeCompanyProfile(value: unknown): Prisma.InputJsonValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ValidationError('El perfil de empresa debe ser un objeto.');
  }
  const input = value as Record<string, unknown>;
  const output: Record<string, string | null> = {};
  for (const [key, raw] of Object.entries(input)) {
    const limit = COMPANY_FIELD_LIMITS[key];
    if (!limit) {
      throw new ValidationError(`El campo "${key}" no es válido en el perfil de empresa.`);
    }
    if (raw === null || raw === undefined) {
      output[key] = null;
      continue;
    }
    if (typeof raw !== 'string') {
      throw new ValidationError(`El campo "${key}" debe ser texto.`);
    }
    const trimmed = raw.trim();
    if (trimmed.length > limit) {
      throw new ValidationError(`El campo "${key}" supera ${limit} caracteres.`);
    }
    output[key] = trimmed.length > 0 ? trimmed : null;
  }
  return output as Prisma.InputJsonValue;
}

function normalizeTimezone(value: unknown): Prisma.InputJsonValue {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError('La zona horaria es obligatoria.');
  }
  const timezone = value.trim();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new ValidationError('La zona horaria no es válida (use un identificador IANA).');
  }
  return timezone;
}

function normalizeCurrency(value: unknown): Prisma.InputJsonValue {
  if (typeof value !== 'string') {
    throw new ValidationError('La moneda base debe ser un código de texto.');
  }
  const currency = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new ValidationError('La moneda base debe ser un código ISO 4217 de 3 letras.');
  }
  return currency;
}

const SETTING_DEFINITIONS: Record<string, SettingDefinition> = {
  [COMPANY_PROFILE_KEY]: {
    category: 'company',
    description: 'Datos legales y de contacto de la empresa para documentos.',
    isSystem: true,
    validate: normalizeCompanyProfile,
  },
  'company.timezone': {
    category: 'company',
    description: 'Zona horaria operativa de la empresa (identificador IANA).',
    isSystem: true,
    validate: normalizeTimezone,
  },
  'currency.base': {
    category: 'finance',
    description: 'Moneda base del sistema (ISO 4217). No habilita conversiones.',
    isSystem: true,
    validate: normalizeCurrency,
  },
};

@Injectable()
export class ConfigurationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll() {
    const rows = await this.prisma.systemSetting.findMany({
      orderBy: [{ category: 'asc' }, { key: 'asc' }],
      include: { updatedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    const storedByKey = new Map(rows.map((row) => [row.key, row]));

    return {
      data: Object.entries(SETTING_DEFINITIONS).map(([key, definition]) => {
        const stored = storedByKey.get(key);
        return {
          key,
          category: definition.category,
          description: definition.description,
          isSystem: definition.isSystem,
          configured: Boolean(stored),
          value: stored?.value ?? null,
          updatedAt: stored?.updatedAt ?? null,
          updatedBy: stored?.updatedBy ?? null,
        };
      }),
    };
  }

  async findOne(key: string) {
    const definition = this.getDefinition(key);
    const stored = await this.prisma.systemSetting.findUnique({
      where: { key },
      include: { updatedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    return {
      key,
      category: definition.category,
      description: definition.description,
      isSystem: definition.isSystem,
      configured: Boolean(stored),
      value: stored?.value ?? null,
      updatedAt: stored?.updatedAt ?? null,
      updatedBy: stored?.updatedBy ?? null,
    };
  }

  async update(
    actor: AuthenticatedUser,
    key: string,
    rawValue: unknown,
    meta: RequestMeta,
  ) {
    const definition = this.getDefinition(key);
    const value = definition.validate(rawValue);
    const before = await this.prisma.systemSetting.findUnique({ where: { key } });

    const row = await this.prisma.systemSetting.upsert({
      where: { key },
      update: { value, updatedByUserId: actor.id },
      create: {
        key,
        value,
        category: definition.category,
        description: definition.description,
        isSystem: definition.isSystem,
        updatedByUserId: actor.id,
      },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: PHASE2_AUDIT_ACTIONS.settingsUpdated,
      entityType: ENTITY_TYPES.setting,
      entityId: key,
      beforeData: before ? { value: before.value } : null,
      afterData: { value: row.value },
      ...meta,
    });

    return this.findOne(key);
  }

  async getCompany() {
    return this.findOne(COMPANY_PROFILE_KEY);
  }

  async updateCompany(
    actor: AuthenticatedUser,
    dto: UpdateCompanyDto,
    meta: RequestMeta,
  ) {
    const value = Object.fromEntries(
      Object.entries(dto).filter(([, fieldValue]) => fieldValue !== undefined),
    );
    return this.update(actor, COMPANY_PROFILE_KEY, value, meta);
  }

  private getDefinition(key: string): SettingDefinition {
    const definition = SETTING_DEFINITIONS[key];
    if (!definition) {
      throw new NotFoundError(
        'SETTING_NOT_FOUND',
        'El parámetro de configuración no existe o no es editable.',
      );
    }
    return definition;
  }
}
