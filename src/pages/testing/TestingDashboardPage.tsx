import { useState } from 'react';
import { ChevronDown, Clock, Code } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import ReportsDashboard from '@/components/testing/reports/ReportsDashboard';
import ScriptGenerator from '@/components/testing/script-generator/ScriptGenerator';
import ScriptsLibrary from '@/components/testing/scripts-library/ScriptsLibrary';
import TestDetailsPanel from '@/components/testing/test-details/TestDetailsPanel';
import TestExecutionTracker from '@/components/testing/test-execution/TestExecutionTracker';
import TestRunner from '@/components/testing/test-execution/TestRunner';
import { TestStatusBadge } from '@/components/testing/TestStatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTesting } from '@/contexts/TestingContext';
import type { AutomationScript, TestCase, TestCategory, TestStatus } from '@/types/testing';

function CategoryItem({
  category,
  onTestCaseClick,
}: {
  category: TestCategory;
  onTestCaseClick: (testCase: TestCase) => void;
}) {
  // Counted here: the stored `category.progress` is never updated and stays at 0.
  const count = (...statuses: TestStatus[]) =>
    category.testCases.filter((tc) => statuses.includes(tc.status)).length;
  const total = category.testCases.length;
  const completed = total - count('Not Started', 'N/A');
  const blocked = count('Blocked');
  return (
    <Collapsible className="surface min-w-0">
      <h3 className="text-sm font-normal">
        <CollapsibleTrigger className="group flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left hover:bg-muted">
          <ChevronDown
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{category.name}</span>
            <span className="block text-muted-foreground">{category.description}</span>
            <span className="mt-1 block tabular-nums">
              {completed} of {total} completed, {count('Passed')} passed, {count('Failed')} failed
              {blocked > 0 && `, ${blocked} blocked`}
            </span>
          </span>
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent>
        {category.testCases.length === 0 ? (
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">
            No tests in this category
          </p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto border-t text-sm">
            {category.testCases.map((testCase) => (
              <li key={testCase.id}>
                <button
                  type="button"
                  className="flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-muted focus-visible:-outline-offset-2"
                  onClick={() => onTestCaseClick(testCase)}
                >
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block break-words font-medium">{testCase.name}</span>
                    <span className="block break-words text-muted-foreground">
                      {testCase.description}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <TestStatusBadge status={testCase.status} />
                    <Badge variant="outline">{testCase.priority}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function TestingDashboard() {
  const { state } = useTesting();
  const { categories, scripts, loading, error } = state;
  const [selectedTestCase, setSelectedTestCase] = useState<TestCase | null>(null);
  const [showScriptGenerator, setShowScriptGenerator] = useState(false);
  const [scriptToRun, setScriptToRun] = useState<AutomationScript | null>(null);
  const [tab, setTab] = useState('categories');

  // Calculate overall progress
  const totalTests = categories.reduce((sum, cat) => sum + cat.testCases.length, 0);
  const completedTests = categories.reduce(
    (sum, cat) =>
      sum + cat.testCases.filter((tc) => tc.status !== 'Not Started' && tc.status !== 'N/A').length,
    0
  );
  const passedTests = categories.reduce(
    (sum, cat) => sum + cat.testCases.filter((tc) => tc.status === 'Passed').length,
    0
  );
  const overallPassRate = completedTests > 0 ? (passedTests / completedTests) * 100 : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Testing"
        description="Test progress before a release"
        actions={
          <Button variant="outline" onClick={() => setShowScriptGenerator(true)}>
            <Code aria-hidden="true" />
            Generate script
          </Button>
        }
      />

      {error ? (
        <DataError resource="the testing data" onRetry={() => window.location.reload()} />
      ) : loading ? (
        <div role="status" aria-label="Loading testing data" className="space-y-6">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <StatGroup className="grid-cols-2 lg:grid-cols-4">
            <Stat label="Tests" value={totalTests} />
            <Stat label="Completed" value={completedTests} />
            <Stat label="Passed" value={passedTests} />
            <Stat label="Pass rate" value={`${overallPassRate.toFixed(1)}%`} />
          </StatGroup>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="categories">Categories</TabsTrigger>
              <TabsTrigger value="scripts">Scripts ({scripts.length})</TabsTrigger>
              <TabsTrigger value="execution">Runs</TabsTrigger>
              <TabsTrigger value="reports">Reports</TabsTrigger>
              <TabsTrigger value="recent">Recent activity</TabsTrigger>
            </TabsList>

            <TabsContent value="categories" className="space-y-3">
              <h2 className="sr-only">Test categories</h2>
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                {categories.map((category) => (
                  <CategoryItem
                    key={category.id}
                    category={category}
                    onTestCaseClick={setSelectedTestCase}
                  />
                ))}
              </div>
            </TabsContent>

            <TabsContent value="scripts" className="space-y-3">
              <h2 className="sr-only">Automation scripts</h2>
              <ScriptsLibrary
                scripts={scripts}
                onScriptRun={(script) => {
                  setScriptToRun(script);
                  setTab('execution');
                }}
              />
            </TabsContent>

            <TabsContent value="execution">
              {scriptToRun ? (
                <TestRunner script={scriptToRun} onExecutionComplete={() => setScriptToRun(null)} />
              ) : (
                <TestExecutionTracker />
              )}
            </TabsContent>

            <TabsContent value="reports">
              <ReportsDashboard />
            </TabsContent>

            <TabsContent value="recent">
              <EmptyState
                icon={Clock}
                className="surface"
                title="No recent activity"
                description="Changes to tests appear here."
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      <TestDetailsPanel
        testCase={selectedTestCase}
        isOpen={!!selectedTestCase}
        onClose={() => setSelectedTestCase(null)}
      />
      <ScriptGenerator open={showScriptGenerator} onOpenChange={setShowScriptGenerator} />
    </div>
  );
}

export default function TestingDashboardPage() {
  return (
    <DashboardLayout>
      <TestingDashboard />
    </DashboardLayout>
  );
}
