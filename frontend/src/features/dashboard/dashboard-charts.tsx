'use client';

import * as React from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const PALETTE = [
  'var(--primary)',
  'var(--accent)',
  'var(--info)',
  'var(--success)',
  'var(--warning)',
  'var(--destructive)',
];

export interface TrendChartPoint {
  key: string;
  label: string;
  total: number;
  count: number;
}

export interface RankedBarItem {
  id: string;
  label: string;
  value: number;
  meta?: string;
  color?: string;
}

export interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color?: string;
}

function niceMaximum(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const magnitude = 10 ** exponent;
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

function compactCurrency(value: number): string {
  if (value >= 1_000_000) return `Bs ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `Bs ${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return `Bs ${Math.round(value)}`;
}

function xLabelStep(length: number): number {
  return Math.max(1, Math.ceil(length / 8));
}

export function SalesTrendChart({
  data,
  className,
}: {
  data: TrendChartPoint[];
  className?: string;
}): React.JSX.Element {
  const gradientId = React.useId().replace(/:/g, '');
  const width = 840;
  const height = 290;
  const padding = { top: 18, right: 18, bottom: 38, left: 70 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const maximum = niceMaximum(Math.max(...data.map((point) => point.total), 0));
  const lastIndex = Math.max(0, data.length - 1);
  const step = data.length > 1 ? innerWidth / lastIndex : 0;
  const x = (index: number) => padding.left + index * step;
  const y = (value: number) => padding.top + innerHeight - (value / maximum) * innerHeight;

  const linePath = data
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${y(point.total).toFixed(2)}`)
    .join(' ');
  const areaPath = `${linePath} L ${x(lastIndex).toFixed(2)} ${padding.top + innerHeight} L ${x(0).toFixed(2)} ${padding.top + innerHeight} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = xLabelStep(data.length);
  const hasSales = data.some((point) => point.total > 0);

  return (
    <div className={cn('relative overflow-x-auto', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full min-w-[560px] sm:h-72"
        role="img"
        aria-label="Evolución mensual de ventas confirmadas"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const lineY = padding.top + innerHeight - tick * innerHeight;
          return (
            <g key={tick}>
              <line
                x1={padding.left}
                y1={lineY}
                x2={padding.left + innerWidth}
                y2={lineY}
                stroke="var(--border)"
                strokeDasharray={tick === 0 ? undefined : '4 6'}
              />
              <text
                x={padding.left - 10}
                y={lineY + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--muted-foreground)"
              >
                {compactCurrency(maximum * tick)}
              </text>
            </g>
          );
        })}

        {hasSales ? (
          <>
            <path d={areaPath} fill={`url(#${gradientId})`} />
            <path
              d={linePath}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        ) : null}

        {data.map((point, index) => (
          <g key={point.key}>
            {hasSales ? (
              <circle
                cx={x(index)}
                cy={y(point.total)}
                r="3.5"
                fill="var(--card)"
                stroke="var(--primary)"
                strokeWidth="2"
              >
                <title>{`${point.label}: ${formatCurrency(point.total)} · ${formatNumber(point.count)} ventas`}</title>
              </circle>
            ) : null}
            {index % labelStep === 0 || index === lastIndex ? (
              <text
                x={x(index)}
                y={height - 12}
                textAnchor="middle"
                fontSize="10"
                fill="var(--muted-foreground)"
              >
                {point.label}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
      {!hasSales ? (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted-foreground">
          Sin ventas confirmadas en el periodo.
        </p>
      ) : null}
    </div>
  );
}

export function TrendBarChart({
  data,
  ariaLabel,
  valueFormatter = formatNumber,
  className,
}: {
  data: TrendChartPoint[];
  ariaLabel: string;
  valueFormatter?: (value: number) => string;
  className?: string;
}): React.JSX.Element {
  const width = 720;
  const height = 220;
  const padding = { top: 16, right: 12, bottom: 34, left: 12 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maximum = Math.max(...data.map((point) => point.total), 0);
  const slot = data.length > 0 ? innerWidth / data.length : innerWidth;
  const barWidth = Math.max(6, slot * 0.55);
  const labelStep = xLabelStep(data.length);

  return (
    <div className={cn('overflow-x-auto', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-48 w-full min-w-[480px]"
        role="img"
        aria-label={ariaLabel}
      >
      <line
        x1={padding.left}
        y1={padding.top + innerHeight}
        x2={padding.left + innerWidth}
        y2={padding.top + innerHeight}
        stroke="var(--border)"
      />
      {data.map((point, index) => {
        const barHeight = maximum > 0 ? (point.total / maximum) * innerHeight : 0;
        const barX = padding.left + index * slot + (slot - barWidth) / 2;
        const barY = padding.top + innerHeight - barHeight;
        return (
          <g key={point.key}>
            <rect
              x={barX}
              y={barY}
              width={barWidth}
              height={barHeight}
              rx={4}
              fill={index === data.length - 1 ? 'var(--accent)' : 'var(--primary)'}
            >
              <title>{`${point.label}: ${valueFormatter(point.total)}`}</title>
            </rect>
            {index % labelStep === 0 || index === data.length - 1 ? (
              <text
                x={padding.left + index * slot + slot / 2}
                y={height - 12}
                textAnchor="middle"
                fontSize="10"
                fill="var(--muted-foreground)"
              >
                {point.label}
              </text>
            ) : null}
          </g>
        );
      })}
      </svg>
    </div>
  );
}

export function RankedBarList({
  items,
  valueFormatter,
  emptyLabel = 'Sin datos en el periodo.',
  className,
}: {
  items: RankedBarItem[];
  valueFormatter: (value: number) => string;
  emptyLabel?: string;
  className?: string;
}): React.JSX.Element {
  const maximum = Math.max(...items.map((item) => item.value), 0);

  if (!items.length) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className={cn('space-y-3.5', className)}>
      {items.map((item, index) => {
        const width = maximum > 0 ? Math.max(2, (item.value / maximum) * 100) : 0;
        const color = item.color ?? PALETTE[index % PALETTE.length];
        return (
          <div key={item.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium" title={item.label}>
                {item.label}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {valueFormatter(item.value)}
                {item.meta ? ` · ${item.meta}` : ''}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{ width: `${width}%`, backgroundColor: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DonutChart({
  segments,
  centerLabel,
  valueFormatter = formatNumber,
  className,
}: {
  segments: DonutSegment[];
  centerLabel: string;
  valueFormatter?: (value: number) => string;
  className?: string;
}): React.JSX.Element {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 70;
  const stroke = 26;
  const circumference = 2 * Math.PI * radius;
  const visibleSegments = segments.filter((segment) => segment.value > 0);
  const preparedSegments = visibleSegments.map((segment, index) => {
    const length = total > 0 ? (segment.value / total) * circumference : 0;
    const offset = visibleSegments
      .slice(0, index)
      .reduce((sum, previous) => sum + (total > 0 ? (previous.value / total) * circumference : 0), 0);
    return {
      segment,
      index,
      dash: `${Math.max(0, length - 2)} ${circumference}`,
      offset: -offset,
    };
  });

  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-6', className)}>
      <div className="relative">
        <svg
          viewBox="0 0 200 200"
          className="size-40"
          role="img"
          aria-label={centerLabel}
        >
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={stroke}
          />
          {preparedSegments.map(({ segment, index, dash, offset }) => (
            <circle
              key={segment.id}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={segment.color ?? PALETTE[index % PALETTE.length]}
              strokeWidth={stroke}
              strokeDasharray={dash}
              strokeDashoffset={offset}
              transform="rotate(-90 100 100)"
            >
              <title>{`${segment.label}: ${valueFormatter(segment.value)} (${((segment.value / total) * 100).toFixed(1)}%)`}</title>
            </circle>
          ))}
          <text
            x="100"
            y="96"
            textAnchor="middle"
            fontSize={valueFormatter(total).length > 12 ? 10 : 15}
            fontWeight="600"
            fill="var(--foreground)"
          >
            {valueFormatter(total)}
          </text>
          <text
            x="100"
            y="114"
            textAnchor="middle"
            fontSize="9"
            fill="var(--muted-foreground)"
          >
            {centerLabel}
          </text>
        </svg>
      </div>

      <ul className="min-w-40 flex-1 space-y-2">
        {visibleSegments.length ? (
          visibleSegments.map((segment, index) => (
            <li key={segment.id} className="flex items-center gap-2 text-sm">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: segment.color ?? PALETTE[index % PALETTE.length] }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {segment.label}
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {valueFormatter(segment.value)}
              </span>
            </li>
          ))
        ) : (
          <li className="text-sm text-muted-foreground">{centerLabel}: sin datos.</li>
        )}
      </ul>
    </div>
  );
}
