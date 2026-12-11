interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  size = 'md',
  className = '',
  ...props 
}) => {
  const baseStyles = {
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontWeight: '500',
    padding: `${size === 'sm' ? '4px 8px' : size === 'lg' ? '12px 24px' : '8px 16px'}`,
    fontSize: '14px',
    transition: 'all 0.2s ease',
    ...props.style
  };

  const variants = {
    primary: { backgroundColor: '#3b82f6', color: 'white', ':hover': { backgroundColor: '#2563eb' } },
    secondary: { backgroundColor: '#e5e7eb', color: '#1f2937', ':hover': { backgroundColor: '#d1d5db' } },
    danger: { backgroundColor: '#ef4444', color: 'white', ':hover': { backgroundColor: '#dc2626' } }
  };

  return (
    <button 
      className={`btn btn-${variant} btn-${size} ${className}`}
      style={{ ...baseStyles, ...(variants[variant], variants[variant][':hover']) }}
      {...props}
    >
      {children}
    </button>
  );
};
