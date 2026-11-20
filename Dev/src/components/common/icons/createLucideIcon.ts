import { createElement, forwardRef } from 'react';
import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from 'react';

export type SvgElementName =
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'path'
  | 'polygon'
  | 'polyline'
  | 'rect';

export type LucideIconNode = ReadonlyArray<
  readonly [elementName: SvgElementName, attrs: Readonly<Record<string, string>>]
>;

export interface LucideIconData {
  readonly name: string;
  readonly node: LucideIconNode;
  readonly aliases?: readonly string[];
  readonly size?: number;
}

export interface LucideProps extends Partial<Omit<SVGProps<SVGSVGElement>, 'ref'>> {
  size?: string | number;
  /**
   * @deprecated Use `nonScalingStroke` instead.
   */
  absoluteStrokeWidth?: boolean;
  nonScalingStroke?: boolean;
}

export type LucideIcon = ForwardRefExoticComponent<
  LucideProps & RefAttributes<SVGSVGElement>
>;

const DEFAULT_ATTRIBUTES: SVGProps<SVGSVGElement> = {
  xmlns: 'http://www.w3.org/2000/svg',
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

function mergeClasses(...classes: Array<string | undefined | null | false>): string {
  return classes
    .flatMap((item) => (typeof item === 'string' ? item.split(' ') : []))
    .map((item) => item.trim())
    .filter((value, index, array) => Boolean(value) && array.indexOf(value) === index)
    .join(' ');
}

function hasA11yProp(props: Record<string, unknown>): boolean {
  for (const prop in props) {
    if (
      Object.prototype.hasOwnProperty.call(props, prop) &&
      (prop.startsWith('aria-') || prop === 'role' || prop === 'title') &&
      props[prop] != null
    ) {
      return true;
    }
  }
  return false;
}

function toPascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/**
 * React 19 icon factory adapted directly from `lucide-main`
 * (`packages/lucide-react/src/createLucideIcon.ts`, `Icon.ts`, and
 * `packages/shared/src/build/buildLucideIconNode.ts`, ISC License).
 */
export function createLucideIcon(
  iconName: string,
  iconNode: LucideIconNode,
  aliases: readonly string[] = [],
): LucideIcon {
  const aliasClasses = aliases
    .filter((alias) => typeof alias === 'string' && alias.trim() !== '')
    .map((alias) => `lucide-${alias}`);
  const iconClasses = [`lucide-${iconName}`, ...aliasClasses];

  const Component = forwardRef<SVGSVGElement, LucideProps>(
    (
      {
        color = 'currentColor',
        size = 24,
        width,
        height,
        strokeWidth = 2,
        absoluteStrokeWidth = false,
        nonScalingStroke = false,
        className = '',
        children,
        ...rest
      },
      ref,
    ) => {
      const resolvedWidth = width ?? size;
      const resolvedHeight = height ?? size;
      const calculatedStrokeWidth = absoluteStrokeWidth
        ? (Number(strokeWidth) * 24) / Number(resolvedWidth)
        : strokeWidth;

      const hasAccessibleProp =
        Boolean(children) || hasA11yProp(rest as Record<string, unknown>);

      const svgProps: SVGProps<SVGSVGElement> & RefAttributes<SVGSVGElement> = {
        ref,
        ...DEFAULT_ATTRIBUTES,
        width: resolvedWidth,
        height: resolvedHeight,
        stroke: color,
        strokeWidth: calculatedStrokeWidth,
        className: mergeClasses('lucide', ...iconClasses, className),
        ...(hasAccessibleProp ? {} : { 'aria-hidden': 'true' }),
        ...rest,
      };

      return createElement(
        'svg',
        svgProps,
        ...iconNode.map(([tag, attrs], idx) =>
          createElement(tag, {
            key: `${iconName}-${idx}`,
            ...(nonScalingStroke ? { vectorEffect: 'non-scaling-stroke' } : {}),
            ...attrs,
          }),
        ),
        children,
      );
    },
  );

  Component.displayName = toPascalCase(iconName);
  return Component;
}
