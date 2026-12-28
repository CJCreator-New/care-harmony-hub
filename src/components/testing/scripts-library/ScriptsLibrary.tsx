import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Code, Download, Pencil, Play, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { TestStatusBadge } from '@/components/testing/TestStatusBadge';
import type { AutomationScript, TestCategoryType } from '@/types/testing';

/** Stored scripts come back from the browser store with their dates as text. */
const day = (value: Date | string) => format(new Date(value), 'd MMM yyyy');

interface ScriptsLibraryProps {
  scripts: AutomationScript[];
  onScriptEdit?: (script: AutomationScript) => void;
  onScriptDelete?: (scriptId: string) => void;
  onScriptRun?: (script: AutomationScript) => void;
}

const categoryOptions: { value: TestCategoryType; label: string }[] = [
  { value: 'Appointments & Scheduling', label: 'Appointments & Scheduling' },
  { value: 'Billing & Payments', label: 'Billing & Payments' },
  { value: 'Analytics & Reporting', label: 'Analytics & Reporting' },
  { value: 'Care Coordination', label: 'Care Coordination' },
  { value: 'Patient Portal', label: 'Patient Portal' },
  { value: 'Role-Based Access Control', label: 'Role-Based Access Control' },
  { value: 'Laboratory Management', label: 'Laboratory Management' },
  { value: 'Pharmacy Operations', label: 'Pharmacy Operations' },
  { value: 'Telemedicine', label: 'Telemedicine' },
  { value: 'Inventory Management', label: 'Inventory Management' },
  { value: 'Notifications & Messaging', label: 'Notifications & Messaging' },
  { value: 'Security & Compliance', label: 'Security & Compliance' },
  { value: 'Performance & Load Testing', label: 'Performance & Load Testing' },
  { value: 'Accessibility & Usability', label: 'Accessibility & Usability' },
  { value: 'Integration Testing', label: 'Integration Testing' },
];

export default function ScriptsLibrary({
  scripts,
  onScriptEdit,
  onScriptDelete,
  onScriptRun,
}: ScriptsLibraryProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<TestCategoryType | 'all'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'category' | 'lastRun' | 'created'>('created');

  const filteredAndSortedScripts = useMemo(() => {
    const filtered = scripts.filter((script) => {
      const matchesSearch =
        script.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        script.category.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory === 'all' || script.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'category':
          return a.category.localeCompare(b.category);
        case 'lastRun':
          if (!a.lastRun && !b.lastRun) return 0;
          if (!a.lastRun) return 1;
          if (!b.lastRun) return -1;
          return new Date(b.lastRun).getTime() - new Date(a.lastRun).getTime();
        case 'created':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        default:
          return 0;
      }
    });

    return filtered;
  }, [scripts, searchTerm, selectedCategory, sortBy]);

  const handleDownload = (script: AutomationScript) => {
    const blob = new Blob([script.code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${script.name.replace(/\s+/g, '_')}.py`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const facts = (script: AutomationScript) =>
    [
      script.category,
      script.createdAt && `Created ${day(script.createdAt)}`,
      script.lastRun ? `Last run ${day(script.lastRun)}` : 'Never run',
      script.version && `Version ${script.version}`,
    ]
      .filter(Boolean)
      .join(', ');

  return (
    <div className="space-y-6">
      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <Stat label="Scripts" value={scripts.length} />
        <Stat label="Passing" value={scripts.filter((s) => s.lastStatus === 'Passed').length} />
        <Stat
          label="Failing"
          value={scripts.filter((s) => s.lastStatus === 'Failed').length}
          tone={scripts.some((s) => s.lastStatus === 'Failed') ? 'critical' : 'neutral'}
        />
        <Stat label="Categories" value={new Set(scripts.map((s) => s.category)).size} />
      </StatGroup>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="script-search">Search</Label>
          <Input
            id="script-search"
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="script-category">Category</Label>
          <Select
            value={selectedCategory}
            onValueChange={(value: TestCategoryType | 'all') => setSelectedCategory(value)}
          >
            <SelectTrigger id="script-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categoryOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="script-sort">Order</Label>
          <Select
            value={sortBy}
            onValueChange={(value: 'name' | 'category' | 'lastRun' | 'created') => setSortBy(value)}
          >
            <SelectTrigger id="script-sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="created">Newest first</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="category">Category</SelectItem>
              <SelectItem value="lastRun">Last run</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {filteredAndSortedScripts.length === 0 ? (
        <EmptyState
          icon={Code}
          className="surface"
          title={scripts.length === 0 ? 'No scripts yet' : 'No scripts match these choices'}
          description={scripts.length === 0 ? 'Scripts you generate appear here.' : undefined}
          action={
            scripts.length > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('all');
                }}
              >
                Clear search and category
              </Button>
            )
          }
        />
      ) : (
        <ul className="surface divide-y">
          {filteredAndSortedScripts.map((script) => (
            <li
              key={script.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1 basis-64">
                <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="min-w-0 break-words">{script.name}</span>
                  {script.lastStatus && <TestStatusBadge status={script.lastStatus} />}
                </h3>
                <p className="text-sm text-muted-foreground">{facts(script)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onScriptRun?.(script)}
                  aria-label={`Run ${script.name}`}
                >
                  <Play aria-hidden="true" />
                  Run
                </Button>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Show the code of ${script.name}`}
                    >
                      <Code aria-hidden="true" />
                      Code
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                      <DialogTitle>{script.name}</DialogTitle>
                      <DialogDescription>{facts(script)}</DialogDescription>
                    </DialogHeader>
                    <pre
                      tabIndex={0}
                      className="max-h-96 overflow-auto rounded-lg bg-muted p-4 font-mono text-sm"
                    >
                      <code>{script.code}</code>
                    </pre>
                  </DialogContent>
                </Dialog>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownload(script)}
                  aria-label={`Download ${script.name}`}
                >
                  <Download aria-hidden="true" />
                  Download
                </Button>
                {onScriptEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onScriptEdit(script)}
                    aria-label={`Edit ${script.name}`}
                  >
                    <Pencil aria-hidden="true" />
                    Edit
                  </Button>
                )}
                {onScriptDelete && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onScriptDelete(script.id)}
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${script.name}`}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
