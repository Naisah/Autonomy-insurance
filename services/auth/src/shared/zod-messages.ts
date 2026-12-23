import { z, ZodIssueCode, type ZodErrorMap } from 'zod';

// Plain-words messages for request validation. The web and phone show these per field, so the
// zod defaults ("String must contain at most 100 character(s)") reached users as they were.
// A message written in a schema still wins over these.
export const plainMessages: ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      if (issue.received === 'undefined' || issue.received === 'null') return { message: 'This field is required' };
      if (issue.expected === 'integer') return { message: 'Enter a whole number' };
      if (issue.expected === 'number') return { message: 'Enter a number' };
      break;
    case ZodIssueCode.too_small:
      if (issue.type === 'string') {
        return { message: Number(issue.minimum) <= 1 ? 'This field is required' : `Use at least ${issue.minimum} characters` };
      }
      if (issue.type === 'number') return { message: issue.inclusive ? `Enter ${issue.minimum} or more` : `Enter a number above ${issue.minimum}` };
      break;
    case ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `Use ${issue.maximum} characters or fewer` };
      if (issue.type === 'number') return { message: issue.inclusive ? `Enter ${issue.maximum} or less` : `Enter a number below ${issue.maximum}` };
      break;
    case ZodIssueCode.invalid_string:
      if (issue.validation === 'email') return { message: 'Enter a valid email address' };
      break;
    case ZodIssueCode.invalid_enum_value:
      return { message: 'Choose one of the options' };
    default:
      break;
  }
  return { message: ctx.defaultError };
};

z.setErrorMap(plainMessages);
