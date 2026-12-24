import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from '@radix-ui/react-slot';
import styles from './Button.module.css';

const button = cva(styles['root'], {
  variants: {
    variant: {
      action: styles['action'],
      outline: styles['outline'],
      ghost: styles['ghost'],
      danger: styles['danger'],
    },
    size: {
      sm: styles['sm'],
      md: styles['md'],
      lg: styles['lg'],
    },
  },
  defaultVariants: {
    variant: 'action',
    size: 'md',
  },
});

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof button> & {
    asChild?: boolean;
  };

export function Button({ variant, size, asChild, className, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={button({ variant, size, className })} data-component="Button" data-type-part="label" {...props} />;
}
