"""Conservative editorial formatting. Source quotations never pass through here."""
import re
from collections import OrderedDict


def sentence(text: str) -> str:
    text = text.split('\nClarification answers:')[0].strip()
    text = re.sub(r"^(?:please\s+)?(?:we|I)\s+(?:need|want|require|would like)\s+(?:you\s+to\s+|to\s+)?", '', text, flags=re.I)
    text = re.sub(r'^please\s+', '', text, flags=re.I)
    text = ' '.join(text.split())
    text = re.sub(r'^(customers?|users?|visitors?|members?|staff|admins?) to be able to\s+', r'Allow \1 to ', text, flags=re.I)
    if re.match(r'^(?:a|an)\s+', text, re.I):
        text = 'Provide ' + text
    if text:
        text = text[0].upper() + text[1:]
        if text[-1] not in '.!?':
            text += '.'
    return text


def title(text: str) -> str:
    text = sentence(text).rstrip('.')
    # Remove only production scaffolding; retain business verbs and qualifications.
    text = re.sub(r'^(?:implement|configure|build|develop|create|add|include|provide)\s+(?:(?:a|an|the)\s+)?', '', text, flags=re.I)
    text = re.sub(r'^(?:a|an|the)\s+', '', text, flags=re.I)
    match = re.match(r'^(customers?|users?|visitors?|members?|staff|admins?|administrators?)\s+(?:can|must be able to|should be able to|need to be able to)\s+(.+)$', text, re.I)
    if match:
        text = f'Allow {match[1].lower()} to {match[2]}'
    return text[:1].upper() + text[1:]


def question_key(text: str) -> str:
    # Deliberately conservative: different topics, qualifiers and alternatives survive.
    text = re.sub(r'^(?:please\s+)?(?:can|could) you (?:please )?(?:confirm|clarify|specify)\s+', '', text.strip(), flags=re.I)
    text = re.sub(r'^what (?:is|are)\s+', '', text, flags=re.I)
    text = re.sub(r'^the\s+', '', text, flags=re.I)
    return ' '.join(re.findall(r'\w+', text.casefold()))


def scope_group(item) -> str:
    category = (item.category or '').lower()
    if category in {'design', 'usability', 'content', 'acceptance_criterion'}:
        return {'design': 'Design', 'usability': 'Usability', 'content': 'Content', 'acceptance_criterion': 'Quality requirements'}[category]
    text = sentence(item.description).lower()
    for pattern, group in [
        (r'\b(?:cart|checkout|payments?|orders?|inventory|products?|catalogue|catalog)\b', 'Commerce'),
        (r'\b(?:appointments?|booking|reservations?|availability|scheduling)\b', 'Bookings and scheduling'),
        (r'\b(?:reports?|reporting|analytics|dashboard)\b', 'Reporting'),
        (r'\b(?:login|sign.in|accounts?|permissions?|authentication)\b', 'Accounts and access'),
        (r'\b(?:notifications?|emails?|messages?|confirmations?)\b', 'Communications'),
        (r'\b(?:integration|api|sync|webhook)\b', 'Integrations'),
    ]:
        if re.search(pattern, text):
            return group
    return 'Core functionality'


def consolidated_questions(questions):
    """Merge exact rephrasings only; retain distinct answers, qualifiers and topics."""
    groups = OrderedDict()
    answered = {(str(q.related_item_id), question_key(q.question)) for q in questions
                if q.resolution == 'resolved' and (q.answer or '').strip()}
    for q in questions:
        if ((str(q.related_item_id), question_key(q.question)) in answered
                and q.resolution != 'resolved' and not (q.answer or '').strip()
                and not getattr(q, 'history', None)):
            continue
        key = (str(q.related_item_id), question_key(q.question), q.resolution or 'open', (q.answer or '').strip())
        previous = groups.get(key)
        if previous is None or str(q.priority) < str(previous.priority):
            groups[key] = q
    return list(groups.values())

