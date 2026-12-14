import { ChevronDownIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { cn } from '@opencompany/ui/lib/utils';
import { codeLanguages, languageLabel } from '../lib/languages.ts';

export function LanguageMenu({
  language,
  onChange,
  className,
}: {
  language: string;
  onChange: (language: string) => void;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            aria-label={`Language: ${languageLabel(language)}`}
            className={cn('text-muted-foreground', className)}
          />
        }
      >
        {languageLabel(language)}
        <ChevronDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 min-w-40 overflow-y-auto">
        <DropdownMenuRadioGroup value={language} onValueChange={(value) => onChange(String(value))}>
          {codeLanguages.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id} closeOnClick>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
