import React, { ReactNode } from 'react';
import { Loader2, Upload } from 'lucide-react';

interface FileUploadAreaProps {
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isProcessing?: boolean;
  multiple?: boolean;
  accept?: string;
  title?: string;
  description?: string;
  icon?: ReactNode;
  className?: string;
}

export function FileUploadArea({
  onChange,
  isProcessing = false,
  multiple = false,
  accept,
  title = "Cargar Materiales",
  description = "PDF, Word o TXT.",
  icon = <Upload className="text-primary" />,
  className = ""
}: FileUploadAreaProps) {
  return (
    <div className={`p-8 md:p-10 border border-dashed border-border hover:border-primary/50 rounded-xl flex flex-col items-center gap-3.5 relative bg-card hover:bg-muted/30 transition-[border-color,background-color] duration-150 ease-out group ${className}`}>
      <input 
        type="file" 
        multiple={multiple} 
        accept={accept}
        className="absolute inset-0 opacity-0 cursor-pointer" 
        onChange={onChange} 
      />
      <div className="w-12 h-12 rounded-sm bg-primary/10 flex items-center justify-center group-hover:scale-105 transition-transform duration-150 ease-out">
        {isProcessing ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : icon}
      </div>
      <div className="text-center space-y-1">
        <p className="font-headline font-semibold text-base text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground leading-relaxed [text-wrap:pretty]">{description}</p>
      </div>
    </div>
  );
}
