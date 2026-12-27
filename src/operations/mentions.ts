/**
 * Mention resolution against a card's board members.
 */
import {
  hasPlainMentions,
  MentionResolution,
  resolveMentions,
} from "../lib/mentions.js";
import { getBoardMembers } from "./boards.js";
import { getCard } from "./cards.js";

/**
 * Convert plain `@username` / `@Full Name` mentions in comment text to
 * PLANKA markup. Only fetches board members when the text actually contains
 * plain mentions, so ordinary comments cost no extra requests.
 */
export async function resolveCommentMentions(
  cardId: string,
  text: string
): Promise<MentionResolution> {
  if (!hasPlainMentions(text)) {
    return resolveMentions(text, []);
  }

  const { card } = await getCard(cardId);
  const members = await getBoardMembers(card.boardId);
  return resolveMentions(text, members);
}
