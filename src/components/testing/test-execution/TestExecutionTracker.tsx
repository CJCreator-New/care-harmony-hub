import React, { useState } from 'react';
import { format } from 'date-fns';
import { Download, FileText, Upload } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Textarea } from '@/components/ui/textarea';
import { TestStatusBadge } from '@/components/testing/TestStatusBadge';
import { useTesting } from '@/contexts/TestingContext';
import type { TestExecutionResult } from '@/types/testing';

interface TestExecutionTrackerProps {
  onExecutionComplete?: (results: TestExecutionResult[]) => void;
}

interface PlaywrightResult {
  test: string;
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  error?: string;
  project?: string;
  browser?: string;
}

interface PlaywrightReport {
  results: PlaywrightResult[];
  summary: {
    passed: number;
    failed: number;
    skipped: number;
    total: number;
    duration: number;
  };
}

export default function TestExecutionTracker({ onExecutionComplete }: TestExecutionTrackerProps) {
  const { state, addExecutionResult } = useTesting();
  const { executionResults } = state;
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFailed, setImportFailed] = useState(false);
  const [importFormat, setImportFormat] = useState<'json' | 'junit' | 'manual'>('json');

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      setImportText(content);
      setImportFailed(false);
    };
    reader.readAsText(file);
  };

  const parsePlaywrightResults = (jsonContent: string): TestExecutionResult[] => {
    try {
      const report: PlaywrightReport = JSON.parse(jsonContent);
      return report.results.map((result) => ({
        id: `exec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        testCaseId: result.test, // This would need to be mapped to actual test case IDs
        runAt: new Date(),
        status:
          result.status === 'passed' ? 'Passed' : result.status === 'failed' ? 'Failed' : 'N/A',
        duration: result.duration,
        errorMessage: result.error,
        logs: `Browser: ${result.browser || 'Unknown'}\nProject: ${result.project || 'Unknown'}`,
      }));
    } catch (error) {
      console.error('Error parsing Playwright results:', error);
      return [];
    }
  };

  const parseJUnitResults = (xmlContent: string): TestExecutionResult[] => {
    // Basic JUnit XML parsing - in a real implementation, you'd use a proper XML parser
    const results: TestExecutionResult[] = [];
    const testcaseRegex = /<testcase[^>]*name="([^"]*)"[^>]*time="([^"]*)"[^>]*>/g;
    const failureRegex = /<failure[^>]*>([\s\S]*?)<\/failure>/g;

    let match;
    while ((match = testcaseRegex.exec(xmlContent)) !== null) {
      const testName = match[1];
      const duration = parseFloat(match[2]) * 1000; // Convert to milliseconds

      // Check for failure
      const failureMatch = failureRegex.exec(xmlContent);
      const hasFailure = failureMatch !== null;

      results.push({
        id: `exec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        testCaseId: testName,
        runAt: new Date(),
        status: hasFailure ? 'Failed' : 'Passed',
        duration,
        errorMessage: hasFailure ? failureMatch[1] : undefined,
      });
    }

    return results;
  };

  const closeImport = () => {
    setIsImportDialogOpen(false);
    setImportText('');
    setImportFailed(false);
  };

  const importResults = () => {
    let results: TestExecutionResult[] = [];

    switch (importFormat) {
      case 'json':
        results = parsePlaywrightResults(importText);
        break;
      case 'junit':
        results = parseJUnitResults(importText);
        break;
      case 'manual':
        // For manual entry, we'd need a different UI
        break;
    }

    if (results.length === 0) {
      setImportFailed(true);
      return;
    }

    // Add results to context
    results.forEach((result) => addExecutionResult(result));

    if (onExecutionComplete) {
      onExecutionComplete(results);
    }

    closeImport();
  };

  const exportResults = () => {
    const exportData = {
      executions: executionResults,
      exportedAt: new Date().toISOString(),
      totalExecutions: executionResults.length,
      summary: {
        passed: executionResults.filter((r) => r.status === 'Passed').length,
        failed: executionResults.filter((r) => r.status === 'Failed').length,
        blocked: executionResults.filter((r) => r.status === 'Blocked').length,
        notStarted: executionResults.filter((r) => r.status === 'Not Started').length,
      },
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `test-executions-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Group executions by date
  const groupedExecutions = executionResults.reduce(
    (groups, execution) => {
      const date = execution.runAt.toDateString();
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(execution);
      return groups;
    },
    {} as Record<string, TestExecutionResult[]>
  );

  const withStatus = (status: string) => executionResults.filter((r) => r.status === status).length;
  const averageDuration =
    executionResults.length > 0
      ? Math.round(
          executionResults.reduce((sum, r) => sum + (r.duration || 0), 0) / executionResults.length
        )
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Test runs</h2>
        <div className="flex flex-wrap gap-2">
          <Dialog
            open={isImportDialogOpen}
            onOpenChange={(open) => (open ? setIsImportDialogOpen(true) : closeImport())}
          >
            <DialogTrigger asChild>
              <Button variant="outline">
                <Upload aria-hidden="true" />
                Import results
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Import test results</DialogTitle>
                <DialogDescription>
                  Choose a report file, or paste its content. The results are kept until you reload
                  the app.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="import-format">Format</Label>
                  <Select
                    value={importFormat}
                    onValueChange={(value) => {
                      setImportFormat(value as typeof importFormat);
                      setImportFailed(false);
                    }}
                  >
                    <SelectTrigger id="import-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="json">Playwright JSON report</SelectItem>
                      <SelectItem value="junit">JUnit XML</SelectItem>
                      <SelectItem value="manual">Manual entry</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="import-file">File</Label>
                  <Input
                    id="import-file"
                    type="file"
                    accept={
                      importFormat === 'json' ? '.json' : importFormat === 'junit' ? '.xml' : '*'
                    }
                    onChange={handleFileUpload}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="import-content">Report content</Label>
                  <Textarea
                    id="import-content"
                    value={importText}
                    onChange={(e) => {
                      setImportText(e.target.value);
                      setImportFailed(false);
                    }}
                    rows={10}
                    className="font-mono"
                    aria-invalid={importFailed}
                    aria-describedby={importFailed ? 'import-error' : undefined}
                  />
                  {importFailed && (
                    <p id="import-error" role="alert" className="text-sm text-destructive">
                      {importFormat === 'manual'
                        ? 'Manual entry cannot be imported yet. Choose another format.'
                        : 'No results could be read. Check the format and the content.'}
                    </p>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={closeImport}>
                  Cancel
                </Button>
                <Button onClick={importResults} disabled={!importText.trim()}>
                  Import results
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button
            variant="outline"
            onClick={exportResults}
            disabled={executionResults.length === 0}
          >
            <Download aria-hidden="true" />
            Export results
          </Button>
        </div>
      </div>

      <Alert role="note">
        <AlertDescription className="!pl-0">
          Runs started on this page are simulated: no browser is opened. Import a report for real
          results.
        </AlertDescription>
      </Alert>

      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <Stat label="All runs" value={executionResults.length} />
        <Stat label="Passed" value={withStatus('Passed')} />
        <Stat
          label="Failed"
          value={withStatus('Failed')}
          tone={withStatus('Failed') > 0 ? 'critical' : 'neutral'}
        />
        <Stat label="Average duration" value={`${averageDuration} ms`} />
      </StatGroup>

      {executionResults.length === 0 ? (
        <EmptyState
          icon={FileText}
          className="surface"
          title="No test runs yet"
          description="Import test results to see them here."
        />
      ) : (
        Object.entries(groupedExecutions)
          .sort(([a], [b]) => new Date(b).getTime() - new Date(a).getTime())
          .map(([date, executions]) => (
            <section key={date} className="surface">
              <h3 className="flex items-center justify-between gap-4 border-b px-4 py-3 text-sm font-semibold">
                {format(new Date(date), 'd MMM yyyy')}
                <span className="font-normal text-muted-foreground">
                  {executions.length} {executions.length === 1 ? 'run' : 'runs'}
                </span>
              </h3>
              <ul className="divide-y text-sm">
                {executions.map((execution) => (
                  <li
                    key={execution.id}
                    className="flex items-start justify-between gap-4 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words font-medium">{execution.testCaseId}</p>
                      <p className="tabular-nums text-muted-foreground">
                        {format(execution.runAt, 'HH:mm:ss')}
                        {execution.duration ? `, ${execution.duration} ms` : ''}
                      </p>
                      {execution.errorMessage && (
                        <p className="break-words text-destructive">{execution.errorMessage}</p>
                      )}
                    </div>
                    <TestStatusBadge status={execution.status} />
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
