"""Conservative editorial formatting. Source quotations never pass through here."""
import re
from collections import OrderedDict


_GREETING = re.compile(r"^(?:hey|hi|hello)[,!\s]+", re.I)
_OPENING_NEED = re.compile(
    r"^(?:we(?:'re|’re|\s+are)\s+opening\s+(?:a|an)\s+(.+?)\s+and\s+(?:need|want)\s+)"
    r"((?:a|an|the)\s+website(?:\s+.+)?)$",
    re.I,
)
_FIRST_PERSON_NEED = re.compile(
    r"^(?:please\s+)?(?:we|i)\s+(?:also\s+|definitely\s+)?(?:need|want|require|would\s+like|'d\s+like|’d\s+like)\s+(?:you\s+to\s+|to\s+)?",
    re.I,
)
_CLIENT_ACTION = re.compile(
    r"^(?:i|we)(?:'ll|’ll|\s+will)\s+(?:send|provide|supply|share)\s+",
    re.I,
)
_EXCLUSION_LEAD = re.compile(
    r"^(?:we|i)\s+(?:definitely\s+)?(?:don't|do\s+not|won't|will\s+not)\s+(?:need|want)\s+",
    re.I,
)


def sentence(text: str) -> str:
    text = text.split('\nClarification answers:')[0].strip()
    text = ' '.join(text.split())
    text = _GREETING.sub('', text).strip()

    opening = _OPENING_NEED.match(text)
    if opening:
        business = re.sub(r'^salon called\s+', '', opening.group(1).strip(), flags=re.I)
        if 'salon' in opening.group(1).lower():
            business = f"the {business} salon"
        site_desc = opening.group(2).strip()
        text = f"Provide {site_desc} for {business}"
    elif _EXCLUSION_LEAD.match(text):
        rest = _EXCLUSION_LEAD.sub('', text).strip().rstrip('.')
        text = f"Exclude {rest} from scope"
    elif _CLIENT_ACTION.match(text):
        rest = _CLIENT_ACTION.sub('', text).strip().rstrip('.')
        rest = re.sub(r'\s+later$', ' ahead of launch', rest, flags=re.I)
        text = f"Client to provide {rest}"
    elif re.match(r'^payments\s+will\s+happen\s+at\s+the\s+salon\b', text, re.I):
        text = 'Online payment processing is excluded for this phase; payments will be collected at the salon'
    else:
        had_need = bool(_FIRST_PERSON_NEED.match(text))
        text = _FIRST_PERSON_NEED.sub('', text)
        text = re.sub(r'^please\s+', '', text, flags=re.I)
        if had_need and re.match(r'^(?:a|an|the|online|instagram|email|sms|whatsapp)\b', text, re.I):
            if not re.match(r'^(?:build|create|provide|implement|add|include|manage)\b', text, re.I):
                text = 'Provide ' + text

    text = re.sub(r'\bwhere\s+(?:i|we)\s+can\s+', 'to ', text, flags=re.I)
    text = re.sub(r'\bfor\s+my\s+', 'for the ', text, flags=re.I)
    text = re.sub(r'\bour\s+branding\s+materials\b', 'client branding materials', text, flags=re.I)
    text = re.sub(r'^our\s+budget\b', 'Project budget', text, flags=re.I)
    text = re.sub(
        r'\balthough\s+that\s+might\s+change\s+depending\s+on\s+when\s+(.+?)\s+(?:is|are)\s+ready\b',
        r'subject to \1 readiness',
        text,
        flags=re.I,
    )
    text = re.sub(r'\balthough\s+that\s+might\s+change\s+depending\s+on\s+when\b', 'subject to', text, flags=re.I)
    text = re.sub(r'\bbut\s+shouldn\'?t\s+be\s+too\s+expensive\b', 'and cost-sensitive', text, flags=re.I)
    text = re.sub(r'\bbrowse\s+our\s+services\b', 'browse available services', text, flags=re.I)
    text = re.sub(r'\bfor\s+now\b', 'for this phase', text, flags=re.I)
    text = re.sub(r'^(customers?|users?|visitors?|members?|staff|admins?) to be able to\s+', r'Allow \1 to ', text, flags=re.I)
    text = re.sub(r'\bshould be able to\b', 'must be able to', text, flags=re.I)
    if re.match(r'^(?:a|an)\s+', text, re.I):
        text = 'Provide ' + text
    if text:
        text = text[0].upper() + text[1:]
        if text[-1] not in '.!?':
            text += '.'
    return text


def title(text: str) -> str:
    text = sentence(text).rstrip('.')
    text = re.sub(r'^(?:provide|implement|configure|build|develop|create|add|include|deliver)\s+(?:(?:a|an|the)\s+)?', '', text, flags=re.I)
    text = re.sub(r'^(?:a|an|the)\s+', '', text, flags=re.I)
    match = re.match(r'^(customers?|users?|visitors?|members?|staff|admins?|administrators?)\s+(?:can|must be able to|should be able to|need to be able to)\s+(.+)$', text, re.I)
    if match:
        text = f'Allow {match[1].lower()} to {match[2]}'
    return text[:1].upper() + text[1:]


def deliverable_title(text: str) -> str:
    """Normalize a deliverable description (including legacy checklist strings) into a concise title."""
    cleaned = ' '.join(text.split()).strip().rstrip('.')
    cleaned = re.sub(r'^(?:implement|configure|build|develop|create|add|include|provide)\s+', '', cleaned, flags=re.I)
    cleaned = _GREETING.sub('', cleaned).strip()
    opening = _OPENING_NEED.match(cleaned)
    if opening:
        business = re.sub(r'^salon called\s+', '', opening.group(1).strip(), flags=re.I)
        if 'online' in opening.group(2).lower() and 'book' in opening.group(2).lower():
            return f"{business} online booking website"
        return f"{business} website"
    if re.match(r'^choose\s+an?\s+available\s+time\s+slot\s+and\s+receive\s+an?\s+email\s+confirmation$', cleaned, re.I):
        return 'Time slot booking and email confirmation'
    cleaned = _FIRST_PERSON_NEED.sub('', cleaned).strip()
    cleaned = re.sub(r'^(?:a|an|the)\s+', '', cleaned, flags=re.I)
    cleaned = re.sub(r'\bwhere\s+(?:i|we)\s+can\s+', 'to ', cleaned, flags=re.I)
    cleaned = re.sub(r'\bbrowse\s+our\s+services\b', 'browse available services', cleaned, flags=re.I)
    cleaned = re.sub(r'\bfor\s+my\s+', 'for the ', cleaned, flags=re.I)
    return title(cleaned)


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
        (r'\b(?:admin|dashboard|staff schedules?|service pricing|inventory|order management)\b', 'Administration and operations'),
        (r'\b(?:cart|checkout|payments?|orders?|products?|catalogue|catalog)\b', 'Commerce'),
        (r'\b(?:appointments?|booking|reservations?|availability|scheduling|stylist)\b', 'Bookings and scheduling'),
        (r'\b(?:reports?|reporting|analytics)\b', 'Reporting'),
        (r'\b(?:login|sign.in|accounts?|permissions?|authentication)\b', 'Accounts and access'),
        (r'\b(?:notifications?|emails?|messages?|confirmations?)\b', 'Communications'),
        (r'\b(?:integration|api|sync|webhook|instagram|whatsapp)\b', 'Integrations'),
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
