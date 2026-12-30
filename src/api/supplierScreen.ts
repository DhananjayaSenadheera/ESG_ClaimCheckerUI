export const TESTS = ['Sbti', 'EuEmissions', 'UkEmissions', 'Offsets', 'Asa', 'Cma'] as const
export type Test = (typeof TESTS)[number]
export type State = 'RecordFound' | 'NoRecordFound' | 'NotChecked'
export type Relation = 'Company' | 'Parent' | 'Neither'
export type RuleAnswer = 'Yes' | 'No' | 'NotKnown'
export type Gap = { kind: 'NoCopy' | 'TooOld' | 'NoAnswer' | 'Unreadable' | 'TooMany' | 'NoName'; about: string | null }
export type Source = { name: string; fileHash: string | null; lookedAt: string | null; dataTo: string | null; byHand: boolean }
export type FoundRecord = {
  key: string; title: string; why: 'SameNumber' | 'SameLei' | 'ParentLei' | 'SameName' | 'PartOfName' | 'FoundBySearch'
  url: string | null; date: string | null; facts: { label: string; value: string }[]
}
export type TestResult = {
  test: Test; state: State; waiting: number; gaps: Gap[]; sources: Source[]; names: string[]
  records: { record: FoundRecord; relation: Relation | null }[]; noLongerListed: string[]; informal: { words: string; count: number }[]
}
export type RuleResult = { id: string; text: string; test: Test | null; fact: State | null; answer: RuleAnswer | null }
export type ScreenResult = { version: string; companyNumber: string; legalName: string; parentName: string | null; copyDays: number; tests: TestResult[]; rules: RuleResult[] }
export type Rule = { id: string; text: string; test: Test | null; createdBy: string; createdAt: string }
export type RecordLink = { test: Test; key: string; title: string; relation: Relation; step: number; decidedBy: string; decidedAt: string }
/** `ownNames`: a person wrote the names. `seen` is the fingerprint of the result: it goes back with a decision, so nobody decides on something they have not seen. */
export type ScreenView = {
  step: number; names: string[]; ownNames: boolean; rules: Rule[]
  search: { step: number; requestedBy: string; requestedAt: string; parentChecked: boolean } | null
  result: ScreenResult | null; seen: string | null; links: RecordLink[]
}
export const MOST_NAMES = 6
export type Choice = 'GoAhead' | 'LookCloser' | 'DoNotUse'
export type Decision = { id: string; step: number; choice: Choice; note: string; decidedBy: string; decidedAt: string; result: ScreenResult; seal: string }
export type Replay = { same: boolean; parts: { name: string; same: boolean }[] }

export const testName: Record<Test, string> = {
  Sbti: 'Climate targets (SBTi)', EuEmissions: 'EU emissions registry', UkEmissions: 'UK emissions registry',
  Offsets: 'Carbon offset registries', Asa: 'Advertising rulings (ASA)', Cma: 'Consumer cases (CMA)',
}
export const stateText: Record<State, string> = { RecordFound: 'Record found', NoRecordFound: 'No record found', NotChecked: 'Not checked' }
export const relationText: Record<Relation, string> = { Company: 'This company', Parent: 'Its parent', Neither: 'Neither' }
export const answerText: Record<RuleAnswer, string> = { Yes: 'Yes', No: 'No', NotKnown: 'Not known' }
/** The customer's own decision. The order says nothing, and none is ever suggested. */
export const choiceText: Record<Choice, string> = { GoAhead: 'Go ahead', LookCloser: 'Look closer', DoNotUse: 'Do not use' }
export const whyText: Record<FoundRecord['why'], string> = {
  SameNumber: 'Same company number', SameLei: 'Same global company ID', ParentLei: 'The parent’s global company ID', SameName: 'Same name',
  PartOfName: 'Part of the name is the same', FoundBySearch: 'The site finds it for this name',
}

const quoted = (words: string | null) => (words ? ` for “${words}”` : '')

/** Why a source was not looked through in full. */
export function gapText(gap: Gap, copyDays: number): string {
  switch (gap.kind) {
    case 'NoCopy': return `There is no copy of ${gap.about ?? 'this source'} yet.`
    case 'TooOld': return `Nobody has looked at ${gap.about ?? 'this source'} for more than ${copyDays} days.`
    case 'NoAnswer': return `The site gave no answer${quoted(gap.about)}.`
    case 'Unreadable': return `The site’s answer${quoted(gap.about)} could not be read.`
    case 'TooMany': return gap.about ? `The site has more${quoted(gap.about)} than it shows at once.` : 'More records fit these names than are shown here. Search with more of the name.'
    case 'NoName': return gap.about ? `The name “${gap.about}” cannot be searched: these sources use Latin letters. Write it the way it is spelled in English.` : 'There is no name to search with.'
  }
}
