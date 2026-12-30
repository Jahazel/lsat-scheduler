import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const serverActionShape = [
  {
    selector: "Program:has(> ExpressionStatement[directive='use server']) > ExportNamedDeclaration > :not(FunctionDeclaration, TSTypeAliasDeclaration, TSInterfaceDeclaration)",
    message: "Export each Server Action as an async function, so the rule below can check it (rule 29).",
  },
  {
    selector: "Program:has(> ExpressionStatement[directive='use server']) > ExportNamedDeclaration > FunctionDeclaration > BlockStatement:not([body.length=1]:has(> ReturnStatement[argument.callee.name='answerAction']))",
    message: "Make the whole body `return answerAction(route, async () => { ... })`, so an unexpected failure answers with a code (rule 29).",
  },
];

const handedToAdapter = ({ parent }) =>
  (parent.type === "CallExpression" && ["callAction", "useRefusableForm"].includes(parent.callee.name) && parent.arguments[0] !== undefined)
  || (parent.type === "JSXExpressionContainer" && parent.parent.type === "JSXAttribute" && parent.parent.name.name === "action"
    && ["ActionForm", "SignOutForm"].includes(parent.parent.parent.name.name));

const handedToComponent = ({ parent }) =>
  parent.type === "JSXExpressionContainer" && parent.parent.type === "JSXAttribute"
  && parent.parent.parent.name.type === "JSXIdentifier" && /^[A-Z]/.test(parent.parent.parent.name.name);

function actionPropName({ identifier }) {
  let signature = identifier.parent;
  while (signature && signature.type !== "TSPropertySignature") signature = signature.parent;
  if (signature?.key.type !== "Identifier") return null;
  const type = signature.typeAnnotation.typeAnnotation;
  const shapes = type.type === "TSUnionType" ? type.types : [type];
  const isAction = (shape) => (shape.type === "TSTypeQuery" && shape === identifier.parent)
    || (shape.type === "TSFunctionType" && identifier.range[0] >= shape.returnType.range[0] && identifier.range[1] <= shape.returnType.range[1]);
  return shapes.some(isAction) ? signature.key.name : null;
}

const destructuredKey = ({ parent }) => {
  const property = parent.type === "AssignmentPattern" ? parent.parent : parent;
  return property.type === "Property" && property.parent.type === "ObjectPattern" && property.key.type === "Identifier" ? property.key.name : null;
};

const callActionsThroughAdapter = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      direct: "Call a Server Action through callAction(action) from @/lib/callAction or useRefusableForm(action) from @/lib/useRefusableForm, or hand it to ActionForm or SignOutForm as `action`, so a lost connection shows the Failure toast and a sign-out leaves the page.",
      directProp: "Call a Server Action prop through callAction(prop) from @/lib/callAction, or pass it on to a component, so a lost connection shows the Failure toast and a sign-out leaves the page.",
    },
  },
  create(context) {
    const actionProps = new Set();
    const handedOn = (node) => handedToAdapter(node) || handedToComponent(node);
    return {
      Program(program) {
        if (!program.body.some((statement) => statement.directive === "use client")) return;
        for (const statement of program.body) {
          if (statement.type !== "ImportDeclaration" || !/(^|\/)actions$/.test(statement.source.value)) continue;
          for (const variable of context.sourceCode.getDeclaredVariables(statement)) {
            for (const reference of variable.references) {
              const prop = actionPropName(reference);
              if (prop) actionProps.add(prop);
              else if (reference.isValueReference && statement.importKind !== "type" && !handedToAdapter(reference.identifier)) {
                context.report({ node: reference.identifier, messageId: "direct" });
              }
            }
          }
        }
        for (const scope of context.sourceCode.scopeManager.scopes) {
          for (const variable of scope.variables) {
            if (!variable.defs.some((def) => actionProps.has(destructuredKey(def.name)))) continue;
            for (const reference of variable.references) {
              if (reference.isRead() && reference.identifier.parent.type !== "TSTypeQuery" && !handedOn(reference.identifier)) {
                context.report({ node: reference.identifier, messageId: "directProp" });
              }
            }
          }
        }
      },
      MemberExpression(node) {
        if (!node.computed && node.property.type === "Identifier" && actionProps.has(node.property.name) && !handedOn(node)) {
          context.report({ node: node.property, messageId: "directProp" });
        }
      },
    };
  },
};

const oneDatabaseConnection = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      setting: "Only src/lib/postgres.ts reads DATABASE_URL, so its host and TLS checks cover every connection. Call getPostgresDatabase().",
      driver: "Only src/lib/postgres.ts opens connections. Call getPostgresDatabase(), or createPostgresConnection for a second database.",
    },
  },
  create(context) {
    return {
      "MemberExpression[property.name='DATABASE_URL'], MemberExpression[property.value='DATABASE_URL'], ObjectPattern > Property[key.name='DATABASE_URL']"(node) {
        context.report({ node, messageId: "setting" });
      },
      "ImportDeclaration[source.value=/^(pg|drizzle-orm.node-postgres)$/]"(node) {
        context.report({ node, messageId: "driver" });
      },
    };
  },
};

const CLASS_SELECTOR = String.raw`/^([^\[]|\[[^\]]*\])*[.][A-Za-z_-]|\[class[~|^$*]?=/`;

const CLASS_NAME_TEST =
  "Test what the student sees or hears (role, name, text, aria state), not class names. Check styling in the verify browser run.";

const DOM_WALK_TEST =
  "Find what the student sees by role, name, or text (getByRole, within, a list item's text), not by stepping through parent, child, or sibling elements.";

const testFileSyntax = [
  ...serverActionShape,
  ...["value", "quasis.0.value.raw"].map((argument) => ({
    selector: `CallExpression[callee.property.name=/^(querySelector|querySelectorAll|closest|matches)$/][arguments.0.${argument}=${CLASS_SELECTOR}]`,
    message: CLASS_NAME_TEST,
  })),
  {
    selector: "CallExpression[callee.property.name=/^(getAttribute|hasAttribute|toHaveAttribute)$/][arguments.0.value='class']",
    message: CLASS_NAME_TEST,
  },
];

const DOM_WALK = {
  selector: "MemberExpression[computed=false][property.name=/^(parent(Element|Node)|children|childNodes|childElementCount|(first|last)(Element)?Child|(next|previous)(Element)?Sibling)$/]",
  message: DOM_WALK_TEST,
};

const NEXT_WEEK_OPTIONS = {
  selector: "ObjectExpression > Property[key.name=/^(priorWeekPracticeTestReviewMinutes|priorSchedules)$/]:not([value.type='MemberExpression'][value.property.name=/^(priorWeekPracticeTestReviewMinutes|priorSchedules)$/])",
  message: "Build the engine's next-week options with nextWeekOptions from @/lib/nextWeekInputs, so every path carries last week's practice test and history the same way.",
};

const SCREENSHOT_READS = {
  group: ["**/screenshotUpload"],
  importNames: ["extractScreenshot", "extractPracticeTestScreenshot"],
  message: "Read a screenshot through readScreenshot from @/lib/screenshotReadQueue, so every screen settles the reply the same way.",
};

const ACTION_COUNTERS = {
  group: ["**/postgresSchema"],
  importNames: ["actionCounters"],
  message: "Count an action through src/lib/actionLimits.ts. It is the only module that reads or writes the counters, so every limit uses the real clock.",
};

const SCHEDULE_RULE_FILES = ["engine", "currentWeeklySchedule", "scheduleDates", "scheduleReasonText", "nextWeekInputs"].map((name) => `src/lib/${name}.ts`);

const NO_MODEL_IN_SCHEDULE_RULES = {
  group: ["@anthropic-ai/*", "**/claudeExtract", "**/screenshotExtractor", "**/screenshotUpload", "**/screenshotReadQueue"],
  message: "Fixed rules build the weekly schedule. A model reads screenshots only; it never creates, changes, or explains a schedule.",
};

const REDUCER_CLOCK_MESSAGE = "A reducer takes the time from its action's `at` field. Read the clock where the action is dispatched.";
const NO_CLOCK_IN_REDUCER = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]:not(CallExpression[callee.name='dispatch'] NewExpression)",
    message: REDUCER_CLOCK_MESSAGE,
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']:not(CallExpression[callee.name='dispatch'] CallExpression)",
    message: REDUCER_CLOCK_MESSAGE,
  },
];

const TEST_DATABASE_BY_HAND_MESSAGE =
  "Call setUpAppTestDatabase() from tests/postgres/appTestDatabase.ts instead of pointing DATABASE_URL at a test database by hand.";
const TEST_DATABASE_BY_HAND = [
  {
    selector: "AssignmentExpression:matches([left.property.name='DATABASE_URL'], [left.property.value='DATABASE_URL'])[right.property.name='setting']",
    message: TEST_DATABASE_BY_HAND_MESSAGE,
  },
  {
    selector: "CallExpression[callee.property.name='stubEnv'][arguments.0.value='DATABASE_URL'][arguments.1.property.name='setting']",
    message: TEST_DATABASE_BY_HAND_MESSAGE,
  },
];

const FAKE_STRIPE_MESSAGE =
  "Answer Stripe with FakeStripe from tests/fakeStripe.ts (install its adapter with setStripeAdapter), not a fetch stub of your own, so the tests and the verify plan helper share one fake Stripe.";
const FAKE_STRIPE_ONLY = [
  { selector: "Literal[value=/api\\.stripe\\.com/]", message: FAKE_STRIPE_MESSAGE },
  { selector: "TemplateElement[value.raw=/api\\.stripe\\.com/]", message: FAKE_STRIPE_MESSAGE },
];

const TEST_ACCOUNT_GUARD = {
  selector: "VariableDeclaration:has(CallExpression[callee.property.name='createAccountAsOwner']) + IfStatement:matches([test.operator='!'][test.argument.type='Identifier'], [test.left.operator='!']):has(ThrowStatement)",
  message: "Drop this check. createAccountAsOwner from tests/postgres/appTestDatabase.ts fails on its own when the Account already exists.",
};

const TEST_ACCOUNT_GUARD_FILES = [
  "accountDeletion", "accountSessions", "accountsStudents", "actionLimits", "admin", "analyticsSnapshots",
  "billingResync", "customerPortal", "dailyCleanup", "fakeStripe", "inactiveAccounts", "onboardingAllOrNothing",
  "planChoice", "planEnd", "practiceTestResults", "scanLimits", "signInGate", "snapshotSources", "stripeMessages",
  "studentEntry", "studentView", "testMonths", "weeklySchedules", "weeklyUpload",
].map((name) => `tests/postgres/${name}.test.ts`);

const drillmap = { rules: { "call-actions-through-adapter": callActionsThroughAdapter, "one-database-connection": oneDatabaseConnection } };

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["tests/**/*.ts"],
    ignores: [
      "tests/postgres/appTestDatabase.ts",
      "tests/postgres/globalSetup.ts",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...TEST_DATABASE_BY_HAND, ...FAKE_STRIPE_ONLY, TEST_ACCOUNT_GUARD],
    },
  },
  {
    files: TEST_ACCOUNT_GUARD_FILES,
    rules: {
      "no-restricted-syntax": ["error", ...TEST_DATABASE_BY_HAND, ...FAKE_STRIPE_ONLY],
    },
  },
  {
    files: ["tests/fakeStripe.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...TEST_DATABASE_BY_HAND],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...serverActionShape],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/lib/screenshotReadQueue.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [SCREENSHOT_READS, ACTION_COUNTERS] }],
    },
  },
  {
    files: ["src/lib/screenshotReadQueue.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [ACTION_COUNTERS] }] },
  },
  {
    files: ["src/lib/actionLimits.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [SCREENSHOT_READS] }] },
  },
  {
    files: SCHEDULE_RULE_FILES,
    rules: { "no-restricted-imports": ["error", { patterns: [SCREENSHOT_READS, ACTION_COUNTERS, NO_MODEL_IN_SCHEDULE_RULES] }] },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/lib/nextWeekInputs.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...serverActionShape, NEXT_WEEK_OPTIONS],
    },
  },
  {
    files: ["src/lib/onboardingWizard.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...serverActionShape, NEXT_WEEK_OPTIONS, ...NO_CLOCK_IN_REDUCER],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    plugins: { drillmap },
    rules: {
      "drillmap/call-actions-through-adapter": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/lib/postgres.ts"],
    plugins: { drillmap },
    rules: { "drillmap/one-database-connection": "error" },
  },
  {
    files: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-properties": [
        "error",
        ...["className", "classList", "getElementsByClassName", "toHaveClass"].map((property) => ({
          property,
          message: CLASS_NAME_TEST,
        })),
        {
          object: "Storage",
          property: "prototype",
          message: "Spy on Object.getPrototypeOf(sessionStorage). From Node 25, the global Storage is Node's own class, not the one behind jsdom's storage, so the spy never fires.",
        },
      ],
      "no-restricted-syntax": ["error", ...testFileSyntax, DOM_WALK, ...FAKE_STRIPE_ONLY],
    },
  },
  {
    files: ["src/app/**/route.ts"],
    ignores: ["src/app/api/auth/\\[...nextauth\\]/route.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        NEXT_WEEK_OPTIONS,
        {
          selector: "ExportNamedDeclaration > :not(FunctionDeclaration, TSTypeAliasDeclaration, TSInterfaceDeclaration)",
          message: "Export each Route Handler as an async function, so the rule below can check it (rule 29).",
        },
        {
          selector: "ExportNamedDeclaration > FunctionDeclaration > BlockStatement:not([body.length=1]:has(> ReturnStatement[argument.callee.name='answerRequest']))",
          message: "Make the whole body `return answerRequest(route, async () => { ... })`, so an unexpected failure answers with a code (rule 29).",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Paper design exports: reference markup for building screens, not app code.
    "docs/design/**",
    // Agent worktrees are separate checkouts with their own lint runs.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
